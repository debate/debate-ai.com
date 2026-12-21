/**
 * @fileoverview Loads `packages/rankings/debate-rankings/data` rankings JSON into D1
 * tables (NPDL, NDT, and the rest of the catalog).
 *
 * The JSON files stay the offline/sync source of truth (`bun run sync-npdl`,
 * `bun run build-ndt-history`, `bun run sync-h2h-history`, …); this script
 * projects them into SQL so the Worker can serve rankings from D1 without
 * bundling the snapshots.
 *
 * Usage (from `apps/debate-web`):
 * ```
 * bun run db:seed:rankings            # write drizzle/seed/rankings-seed.sql + apply locally
 * bun run db:seed:rankings --sql-only # write the SQL file only
 * bun run db:seed:rankings:d1         # write the file, then apply it to Cloudflare D1
 * ```
 * @module .github/scripts/seed-rankings
 */

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { SideBiasDataset } from "../../packages/rankings/debate-rankings/src/side-bias";
import type { CollegeParticipant } from "../../packages/rankings/debate-rankings/src/sync/college-participants";
import type { CollegeResultsRecordsFile } from "../../packages/rankings/debate-rankings/src/sync/college-results-records";
import { slimCollegeResultsRecords } from "../../packages/rankings/debate-rankings/src/sync/college-results-records";
import type { NdtSchoolHistory } from "../../packages/rankings/debate-rankings/src/sync/ndt-school-history";
import type { ParliRoundsSeason } from "../../packages/rankings/debate-rankings/src/sync/parli-tabroom-rounds";
import {
  slimSeasonSideWinRatesForSeed,
  type SeasonSideWinRatesFile,
} from "../../packages/rankings/debate-rankings/src/sync/season-side-win-rates";
import type { NpdlSeasonRankings } from "../../packages/rankings/debate-rankings/src/sync/sync-npdl-rankings";
import type { CollegeParliRankingsSnapshot } from "../../packages/rankings/debate-rankings/src/sync/college-parli-rankings";
import {
  buildRankingsCatalogSeedStatements,
  RANKINGS_CATALOG_DDL,
  type RankingsCatalogSeedInput,
  type RankingsDataFileKind,
} from "../../apps/debate-web/lib/rankings/rankings-catalog-seed-sql";
import {
  buildRankingsSeedStatements,
  D1_STATEMENT_LIMIT_BYTES,
  RANKINGS_DDL,
} from "../../apps/debate-web/lib/rankings/rankings-seed-sql";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const APP_DIR = join(REPO_ROOT, "apps", "debate-web");
const DATA_DIR = join(REPO_ROOT, "packages", "rankings", "debate-rankings", "data");
const SEED_FILE = join(APP_DIR, "drizzle", "seed", "rankings-seed.sql");

function readJson<T>(path: string): T {
  if (!existsSync(path)) throw new Error(`rankings: missing ${path}`);
  return JSON.parse(readFileSync(path, "utf8")) as T;
}

function loadNpdl(): Record<string, NpdlSeasonRankings> {
  return readJson(join(DATA_DIR, "npdl-rankings.json"));
}

function loadNdt(): NdtSchoolHistory[] {
  return readJson(join(DATA_DIR, "ndt-school-history.json"));
}

function loadDataFiles(kind: RankingsDataFileKind, dirName: string): Record<string, string> {
  const root = join(DATA_DIR, dirName);
  const out: Record<string, string> = {};
  if (!existsSync(root)) return out;
  if (kind === "college-results-records") {
    for (const file of readdirSync(root)) {
      if (!file.endsWith(".json")) continue;
      const season = file.replace(/\.json$/, "");
      let body = readFileSync(join(root, file), "utf8").trimEnd();
      // Full who-debated-whom pairings can exceed D1's statement limit; seed the
      // Aff/Neg/Elim stats (+ team list) and keep the full file in package data.
      if (new TextEncoder().encode(body).length > D1_STATEMENT_LIMIT_BYTES - 200) {
        const full = JSON.parse(body) as CollegeResultsRecordsFile;
        body = JSON.stringify(slimCollegeResultsRecords(full));
      }
      out[season] = body;
    }
    return out;
  }
  if (kind === "head-to-head") {
    const indexPath = join(root, "index.json");
    if (existsSync(indexPath)) out["index"] = readFileSync(indexPath, "utf8").trimEnd();
    for (const format of readdirSync(root, { withFileTypes: true })) {
      if (!format.isDirectory()) continue;
      for (const file of readdirSync(join(root, format.name))) {
        if (!file.endsWith(".json")) continue;
        const season = file.replace(/\.json$/, "");
        out[`${format.name}/${season}`] = readFileSync(join(root, format.name, file), "utf8").trimEnd();
      }
    }
    return out;
  }
  for (const format of readdirSync(root, { withFileTypes: true })) {
    if (!format.isDirectory()) continue;
    for (const file of readdirSync(join(root, format.name))) {
      if (!file.endsWith(".json")) continue;
      const season = file.replace(/\.json$/, "");
      let body = readFileSync(join(root, format.name, file), "utf8").trimEnd();
      if (
        kind === "season-side-win-rates" &&
        new TextEncoder().encode(body).length > D1_STATEMENT_LIMIT_BYTES - 200
      ) {
        body = JSON.stringify(slimSeasonSideWinRatesForSeed(JSON.parse(body) as SeasonSideWinRatesFile));
      }
      out[`${format.name}/${season}`] = body;
    }
  }
  return out;
}

function loadCollegeParliFiles(): Record<string, string> {
  const snapshot = readJson<CollegeParliRankingsSnapshot>(join(DATA_DIR, "college-parli-rankings.json"));
  const out: Record<string, string> = {
    index: JSON.stringify({
      seasons: snapshot.seasons,
      fetchedAt: snapshot.fetchedAt,
      sourceUrl: snapshot.sourceUrl,
      coverage: snapshot.coverage,
    }),
  };
  for (const season of snapshot.seasons) {
    const table = snapshot.bySeason[season];
    if (!table) throw new Error(`rankings: college-parli snapshot missing ${season}`);
    out[season] = JSON.stringify(table);
  }
  return out;
}

function loadCatalog(): RankingsCatalogSeedInput {
  const topics = readJson<{ data: Record<string, unknown>[] }>(join(DATA_DIR, "debate-topics.json"));
  const champions = readJson<{ data: Record<string, unknown>[] }>(join(DATA_DIR, "debate-champions.json"));
  const tournaments = readJson<{ data: string[] }>(join(DATA_DIR, "debate-tournaments.json"));
  const legacyLd = readJson<{ data: Record<string, unknown>[] }>(join(DATA_DIR, "legacy-ld-topics.json"));
  const legacyNdt = readJson<{ data: Record<string, unknown>[] }>(join(DATA_DIR, "legacy-ndt-topics.json"));
  const legacyPolicy = readJson<{ data: Record<string, unknown>[] }>(join(DATA_DIR, "legacy-policy-topics.json"));
  return {
    sideBias: readJson<SideBiasDataset>(join(DATA_DIR, "championship-side-bias.json")),
    collegeParticipants: readJson<CollegeParticipant[]>(join(DATA_DIR, "college-results-participants.json")),
    debateTopics: topics.data,
    legacyLdTopics: legacyLd.data,
    legacyNdtTopics: legacyNdt.data,
    legacyPolicyTopics: legacyPolicy.data,
    debateChampions: champions.data,
    debateTournaments: tournaments.data,
    dataFiles: {
      "head-to-head": loadDataFiles("head-to-head", "head-to-head"),
      "season-side-win-rates": loadDataFiles("season-side-win-rates", "season-side-win-rates"),
      "college-results-records": loadDataFiles("college-results-records", "college-results-records"),
      "college-parli": loadCollegeParliFiles(),
    },
    parliRounds: readJson<Record<string, ParliRoundsSeason>>(join(DATA_DIR, "npdl-tabroom-rounds.json")),
  };
}

async function applyLocally(statements: string[]) {
  const driver = createRequire(join(APP_DIR, "package.json")).resolve("@libsql/client");
  const { createClient } = (await import(pathToFileURL(driver).href)) as {
    createClient(config: { url: string; authToken?: string }): {
      execute(statement: string): Promise<unknown>;
      batch(statements: string[], mode: "write"): Promise<unknown>;
      close(): void;
    };
  };
  const client = createClient({
    url: process.env.DATABASE_URL || `file:${join(APP_DIR, "data", "db.sqlite")}`,
    authToken: process.env.DATABASE_AUTH_TOKEN,
  });
  try {
    for (const statement of [...RANKINGS_DDL, ...RANKINGS_CATALOG_DDL]) await client.execute(statement);
    const chunk = 40;
    for (let i = 0; i < statements.length; i += chunk) {
      await client.batch(statements.slice(i, i + chunk), "write");
    }
  } finally {
    client.close();
  }
}

async function main() {
  const sqlOnly = process.argv.slice(2).includes("--sql-only");
  const npdl = loadNpdl();
  const ndt = loadNdt();
  const catalog = loadCatalog();
  const npdlSeasons = Object.keys(npdl).length;
  const npdlRows = Object.values(npdl).reduce((n, s) => n + s.teams.length + s.schools.length, 0);
  const h2hFiles = Object.keys(catalog.dataFiles["head-to-head"]).length;
  const sideFiles = Object.keys(catalog.dataFiles["season-side-win-rates"]).length;
  const collegeRecords = Object.keys(catalog.dataFiles["college-results-records"]).length;
  const parliSeasons = Object.keys(catalog.parliRounds).length;
  const collegeParliFiles = Object.keys(catalog.dataFiles["college-parli"]).length;
  console.log(
    `rankings: npdl ${npdlSeasons} seasons / ${npdlRows} rows; ndt ${ndt.length} schools; ` +
      `topics ${catalog.debateTopics.length}+legacy; champions ${catalog.debateChampions.length}; ` +
      `tournaments ${catalog.debateTournaments.length}; side-bias ${catalog.sideBias.records.length}; ` +
      `college ${catalog.collegeParticipants.length}; h2h ${h2hFiles}; side-rates ${sideFiles}; ` +
      `college-records ${collegeRecords}; parli ${parliSeasons}; college-parli ${collegeParliFiles}`,
  );

  // Core (NPDL/NDT) + catalog; dedupe identical DDL (both create rankings_json_seeds).
  const all = [...buildRankingsSeedStatements(npdl, ndt), ...buildRankingsCatalogSeedStatements(catalog)];
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const statement of all) {
    if (seen.has(statement)) continue;
    seen.add(statement);
    unique.push(statement);
  }

  const sql = `${unique.join(";\n\n")};\n`;
  await mkdir(dirname(SEED_FILE), { recursive: true });
  await writeFile(SEED_FILE, sql, "utf-8");
  console.log(`rankings: wrote ${SEED_FILE} (${(sql.length / 1024 / 1024).toFixed(2)} MB, ${unique.length} statements)`);

  if (sqlOnly) {
    console.log("rankings: --sql-only, skipping local apply");
    return;
  }

  try {
    const apply = unique.filter((s) => !RANKINGS_DDL.includes(s) && !RANKINGS_CATALOG_DDL.includes(s));
    await applyLocally(apply);
    console.log("rankings: applied to the local SQLite database");
  } catch (error) {
    console.error("rankings: local apply failed (the SQL file is still written)", error);
    process.exitCode = 1;
  }
}

await main();
