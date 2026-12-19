/**
 * Deleting a tournament hosted on this site.
 *
 * The D1 schema declares no foreign keys (upstream's data breaks them), so a
 * delete walks `REFERENCES` from the tournament and removes every row that
 * belongs to it — events, entries, ballots, sites used only by this
 * tournament, and the rest — then the tournament itself. Global tables
 * (people, chapters, circuits, settings) are left alone.
 *
 * The demo tournament is never deleted: it is reloaded from the seed, not
 * owned by a host.
 */

import type { Kysely } from "kysely";
import { REFERENCES, TABLES } from "../db/generated/columns";
import { getTabroomKysely } from "../db/runtime";
import { canAdminTournament, isDemoTournament } from "./admin";

/**
 * Whether this id is the demo tournament. Hosted tournaments created after
 * the demo is loaded can receive ids just above 90001, so the check is the
 * demo id itself, not a range.
 */
export function isProtectedTournament(tournId: number): boolean {
  return isDemoTournament(tournId);
}

/**
 * Whether `personId` may delete `tournId`: the creator (`owner`), a tournament
 * `admin`, or a site admin — the same people who can open its admin view —
 * and never a demo tournament.
 */
export async function canDeleteTournament(
  personId: number,
  tournId: number,
  { db = getTabroomKysely() }: { db?: Kysely<any> } = {},
): Promise<boolean> {
  if (isProtectedTournament(tournId)) return false;
  return canAdminTournament(personId, tournId, { db });
}

/** Tables that are directories shared across tournaments, never rows of one. */
const KEEP = new Set([
  "ad",
  "caselist",
  "chapter",
  "chapter_circuit",
  "chapter_judge",
  "chapter_setting",
  "circuit",
  "circuit_membership",
  "circuit_setting",
  "conflict",
  "diocese",
  "district",
  "person",
  "person_quiz",
  "person_setting",
  "practice",
  "practice_student",
  "setting",
  "setting_label",
  "student",
  "student_setting",
  "tabroom_setting",
  "topic",
  "nsda_category",
]);

const TABLE_SET = new Set(TABLES);
const CHUNK = 80;

function chunks<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

function addIds(rows: Map<string, Set<number>>, table: string, ids: Iterable<number>): boolean {
  let set = rows.get(table);
  if (!set) {
    set = new Set();
    rows.set(table, set);
  }
  let grew = false;
  for (const id of ids) {
    if (!Number.isInteger(id) || id <= 0 || set.has(id)) continue;
    set.add(id);
    grew = true;
  }
  return grew;
}

/** Every row that belongs to `tournId`, keyed by table, including the tournament. */
async function collectTournamentRows(db: Kysely<any>, tournId: number): Promise<Map<string, Set<number>>> {
  const rows = new Map<string, Set<number>>();
  addIds(rows, "tourn", [tournId]);

  const linked = (await db.selectFrom("tourn_site").select(["site"]).where("tourn", "=", tournId).execute()) as Array<{
    site: number | null;
  }>;
  for (const { site } of linked) {
    if (!site) continue;
    const other = await db
      .selectFrom("tourn_site")
      .select(["id"])
      .where("site", "=", site)
      .where("tourn", "!=", tournId)
      .executeTakeFirst();
    if (!other) addIds(rows, "site", [site]);
  }

  let grew = true;
  while (grew) {
    grew = false;
    for (const [table, columns] of Object.entries(REFERENCES)) {
      if (KEEP.has(table) || !TABLE_SET.has(table) || table === "tourn") continue;
      for (const [column, { target }] of Object.entries(columns)) {
        if (KEEP.has(target)) continue;
        const parentIds = rows.get(target);
        if (!parentIds?.size) continue;
        for (const chunk of chunks([...parentIds], CHUNK)) {
          const found = (await db.selectFrom(table).select(["id"]).where(column, "in", chunk).execute()) as Array<{
            id: number;
          }>;
          if (addIds(rows, table, found.map((row) => Number(row.id)))) grew = true;
        }
      }
    }
  }
  return rows;
}

/** Tables that nothing still waiting to be deleted points at, so they can go first. */
function deleteOrder(tables: string[]): string[] {
  const remaining = new Set(tables);
  const order: string[] = [];
  while (remaining.size > 0) {
    const leaves = [...remaining].filter((table) => {
      for (const other of remaining) {
        if (other === table) continue;
        const refs = REFERENCES[other];
        if (!refs) continue;
        if (Object.values(refs).some((ref) => ref.target === table)) return false;
      }
      return true;
    });
    const batch = leaves.length > 0 ? leaves : [...remaining];
    for (const table of batch) {
      remaining.delete(table);
      order.push(table);
    }
  }
  return order;
}

/**
 * Removes `tournId` and every row that belongs to it. Returns false when
 * there is no such tournament. Callers check {@link canDeleteTournament} first.
 */
export async function deleteHostedTournament(
  tournId: number,
  { db = getTabroomKysely() }: { db?: Kysely<any> } = {},
): Promise<boolean> {
  const existing = await db.selectFrom("tourn").select(["id"]).where("id", "=", tournId).executeTakeFirst();
  if (!existing) return false;
  const rows = await collectTournamentRows(db, tournId);
  for (const table of deleteOrder([...rows.keys()])) {
    const ids = [...(rows.get(table) ?? [])];
    for (const chunk of chunks(ids, CHUNK)) {
      await db.deleteFrom(table).where("id", "in", chunk).execute();
    }
  }
  return true;
}
