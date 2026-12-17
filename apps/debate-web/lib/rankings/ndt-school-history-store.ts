/**
 * NDT school-history records in D1.
 *
 * Runtime readers use these tables only — there is no JSON response fallback.
 * Seed with `bun run db:seed:rankings` / `db:seed:rankings:d1`, or let
 * `GET /api/rankings/ndt-history` one-shot seed an empty D1 from the ASSETS
 * snapshot (`ndt-school-history-seed.ts`). Refresh the JSON with
 * `bun run build-ndt-history` then re-seed. Schema:
 * `packages/rankings/debate-rankings/migrations/0001_rankings_json.sql` (also created
 * on first use here).
 */

import { sql } from "drizzle-orm";
import type { NdtSchoolHistory, NdtTeamResult } from "@debate-ai/rankings/src/sync/ndt-school-history";
import type { getDBFromContext } from "@/lib/database/context";
import { createMissingSchemaObjects, ensureSchemaOnce, forgetSchemaGuard } from "@/lib/database/schema-guard";
import { NDT_TEAM_RESULT_KINDS, type NdtTeamResultKind } from "./rankings-seed-sql";

type Database = Awaited<ReturnType<typeof getDBFromContext>>;

export { NDT_TEAM_RESULT_KINDS, type NdtTeamResultKind };

const CREATE_SQL = [
  `CREATE TABLE IF NOT EXISTS "ndt_schools" (
  "school" text PRIMARY KEY NOT NULL,
  "position" integer NOT NULL
)`,
  `CREATE TABLE IF NOT EXISTS "ndt_school_years" (
  "school" text NOT NULL,
  "year" integer NOT NULL,
  PRIMARY KEY ("school", "year")
)`,
  `CREATE TABLE IF NOT EXISTS "ndt_team_results" (
  "school" text NOT NULL,
  "kind" text NOT NULL,
  "position" integer NOT NULL,
  "year" integer NOT NULL,
  "team" text NOT NULL,
  "round" text,
  "record" text,
  "seed" integer,
  "rank" integer,
  PRIMARY KEY ("school", "kind", "position")
)`,
  `CREATE INDEX IF NOT EXISTS "idx_ndt_team_results_school_kind"
  ON "ndt_team_results" ("school", "kind")`,
  `CREATE TABLE IF NOT EXISTS "ndt_speaker_awards" (
  "school" text NOT NULL,
  "position" integer NOT NULL,
  "year" integer NOT NULL,
  "speaker" text NOT NULL,
  "rank" integer,
  PRIMARY KEY ("school", "position")
)`,
  `CREATE TABLE IF NOT EXISTS "ndt_coaching_awards" (
  "school" text NOT NULL,
  "position" integer NOT NULL,
  "year" integer NOT NULL,
  "coach" text NOT NULL,
  "award" text NOT NULL,
  PRIMARY KEY ("school", "position")
)`,
  `CREATE TABLE IF NOT EXISTS "rankings_json_seeds" (
  "id" text PRIMARY KEY NOT NULL,
  "hash" text DEFAULT '' NOT NULL,
  "row_count" integer DEFAULT 0 NOT NULL,
  "seeded_at" integer DEFAULT (unixepoch()) NOT NULL
)`,
];

function ensureTables(db: Database): Promise<void> {
  return ensureSchemaOnce("ndt-school-history-tables", async () => {
    await createMissingSchemaObjects(db, CREATE_SQL);
  });
}

/** Forgets that the tables exist, for tests that open a fresh database. */
export function resetNdtTablesForTests(): void {
  forgetSchemaGuard("ndt-school-history-tables");
}

interface SchoolRow {
  school: string;
  position: number;
}

interface YearRow {
  school: string;
  year: number;
}

interface TeamResultRow {
  school: string;
  kind: string;
  position: number;
  year: number;
  team: string;
  round: string | null;
  record: string | null;
  seed: number | null;
  rank: number | null;
}

interface SpeakerRow {
  school: string;
  position: number;
  year: number;
  speaker: string;
  rank: number | null;
}

interface CoachingRow {
  school: string;
  position: number;
  year: number;
  coach: string;
  award: string;
}

function toTeamResult(row: TeamResultRow): NdtTeamResult {
  return {
    year: Number(row.year),
    team: row.team,
    ...(row.round ? { round: row.round } : {}),
    ...(row.record ? { record: row.record } : {}),
    ...(row.seed != null ? { seed: Number(row.seed) } : {}),
    ...(row.rank != null ? { rank: Number(row.rank) } : {}),
  };
}

/**
 * Every school's NDT history, in the JSON's alphabetical order, or `null`
 * when nothing has been seeded yet.
 */
export async function readNdtSchoolHistory(db: Database): Promise<NdtSchoolHistory[] | null> {
  await ensureTables(db);
  const schools = (await db.all(
    sql`SELECT school, position FROM ndt_schools ORDER BY position`,
  )) as SchoolRow[];
  if (schools.length === 0) return null;

  const [years, teams, speakers, coaches] = await Promise.all([
    db.all(sql`SELECT school, year FROM ndt_school_years`) as Promise<YearRow[]>,
    db.all(
      sql`SELECT school, kind, position, year, team, round, record, seed, rank
          FROM ndt_team_results ORDER BY school, kind, position`,
    ) as Promise<TeamResultRow[]>,
    db.all(
      sql`SELECT school, position, year, speaker, rank FROM ndt_speaker_awards ORDER BY school, position`,
    ) as Promise<SpeakerRow[]>,
    db.all(
      sql`SELECT school, position, year, coach, award FROM ndt_coaching_awards ORDER BY school, position`,
    ) as Promise<CoachingRow[]>,
  ]);

  const yearsBySchool = new Map<string, number[]>();
  for (const row of years) {
    const list = yearsBySchool.get(row.school) ?? [];
    list.push(Number(row.year));
    yearsBySchool.set(row.school, list);
  }

  const teamsBySchool = new Map<string, Record<NdtTeamResultKind, NdtTeamResult[]>>();
  for (const row of teams) {
    if (!NDT_TEAM_RESULT_KINDS.includes(row.kind as NdtTeamResultKind)) continue;
    const kind = row.kind as NdtTeamResultKind;
    const bucket = teamsBySchool.get(row.school) ?? {
      elims: [],
      championships: [],
      atLargeBids: [],
      copelandWinners: [],
    };
    bucket[kind].push(toTeamResult(row));
    teamsBySchool.set(row.school, bucket);
  }

  const speakersBySchool = new Map<string, NdtSchoolHistory["speakerAwards"]>();
  for (const row of speakers) {
    const list = speakersBySchool.get(row.school) ?? [];
    list.push({
      year: Number(row.year),
      speaker: row.speaker,
      ...(row.rank != null ? { rank: Number(row.rank) } : {}),
    });
    speakersBySchool.set(row.school, list);
  }

  const coachesBySchool = new Map<string, NdtSchoolHistory["coachingAwards"]>();
  for (const row of coaches) {
    const list = coachesBySchool.get(row.school) ?? [];
    list.push({ year: Number(row.year), coach: row.coach, award: row.award });
    coachesBySchool.set(row.school, list);
  }

  return schools.map((row) => {
    const team = teamsBySchool.get(row.school);
    return {
      school: row.school,
      years: (yearsBySchool.get(row.school) ?? []).slice().sort((a, b) => a - b),
      elims: team?.elims ?? [],
      championships: team?.championships ?? [],
      atLargeBids: team?.atLargeBids ?? [],
      copelandWinners: team?.copelandWinners ?? [],
      speakerAwards: speakersBySchool.get(row.school) ?? [],
      coachingAwards: coachesBySchool.get(row.school) ?? [],
    };
  });
}

/** How many schools are stored (0 when the table is empty or missing). */
export async function countNdtSchools(db: Database): Promise<number> {
  await ensureTables(db);
  const rows = (await db.all(sql`SELECT COUNT(*) AS n FROM ndt_schools`)) as Array<{ n: number }>;
  return Number(rows[0]?.n ?? 0);
}

/**
 * How many NDT team-result rows are stored (elims, championships, bids,
 * Copeland). 0 when the table is empty or missing. A non-zero school count
 * with zero team results means a partial seed that cannot build college
 * all-time / GOAT rankings.
 */
export async function countNdtTeamResults(db: Database): Promise<number> {
  await ensureTables(db);
  const rows = (await db.all(sql`SELECT COUNT(*) AS n FROM ndt_team_results`)) as Array<{ n: number }>;
  return Number(rows[0]?.n ?? 0);
}

/**
 * Replaces every NDT history row with `schools`. Prefer the seed SQL builder
 * for bulk loads; this path is for tests and small fixtures.
 */
export async function saveNdtSchoolHistory(db: Database, schools: readonly NdtSchoolHistory[]): Promise<void> {
  await ensureTables(db);
  await db.run(sql`DELETE FROM ndt_coaching_awards`);
  await db.run(sql`DELETE FROM ndt_speaker_awards`);
  await db.run(sql`DELETE FROM ndt_team_results`);
  await db.run(sql`DELETE FROM ndt_school_years`);
  await db.run(sql`DELETE FROM ndt_schools`);

  for (let position = 0; position < schools.length; position++) {
    const school = schools[position]!;
    await db.run(sql`INSERT INTO ndt_schools (school, position) VALUES (${school.school}, ${position})`);
    for (const year of school.years) {
      await db.run(sql`INSERT INTO ndt_school_years (school, year) VALUES (${school.school}, ${year})`);
    }
    for (const kind of NDT_TEAM_RESULT_KINDS) {
      for (let i = 0; i < school[kind].length; i++) {
        const result = school[kind][i]!;
        await db.run(
          sql`INSERT INTO ndt_team_results (school, kind, position, year, team, round, record, seed, rank)
              VALUES (${school.school}, ${kind}, ${i}, ${result.year}, ${result.team}, ${result.round ?? null},
                      ${result.record ?? null}, ${result.seed ?? null}, ${result.rank ?? null})`,
        );
      }
    }
    for (let i = 0; i < school.speakerAwards.length; i++) {
      const award = school.speakerAwards[i]!;
      await db.run(
        sql`INSERT INTO ndt_speaker_awards (school, position, year, speaker, rank)
            VALUES (${school.school}, ${i}, ${award.year}, ${award.speaker}, ${award.rank ?? null})`,
      );
    }
    for (let i = 0; i < school.coachingAwards.length; i++) {
      const award = school.coachingAwards[i]!;
      await db.run(
        sql`INSERT INTO ndt_coaching_awards (school, position, year, coach, award)
            VALUES (${school.school}, ${i}, ${award.year}, ${award.coach}, ${award.award})`,
      );
    }
  }
}

export { rankingsJsonHash } from "./rankings-seed-sql";

/** Records that `id` was seeded with `hash` and `rowCount` rows. */
export async function markRankingsJsonSeed(
  db: Database,
  id: string,
  hash: string,
  rowCount: number,
): Promise<void> {
  await ensureTables(db);
  await db.run(
    sql`INSERT INTO rankings_json_seeds (id, hash, row_count, seeded_at)
        VALUES (${id}, ${hash}, ${rowCount}, unixepoch())
        ON CONFLICT (id) DO UPDATE SET
          hash = excluded.hash,
          row_count = excluded.row_count,
          seeded_at = unixepoch()`,
  );
}

/** The last seed hash for `id`, or null. */
export async function readRankingsJsonSeedHash(db: Database, id: string): Promise<string | null> {
  await ensureTables(db);
  const rows = (await db.all(
    sql`SELECT hash FROM rankings_json_seeds WHERE id = ${id}`,
  )) as Array<{ hash: string }>;
  return rows[0]?.hash ?? null;
}
