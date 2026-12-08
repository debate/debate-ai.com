/**
 * @fileoverview Admin report of each debater's Debater Level activity counts.
 *
 * Debater Level XP is earned in the browser and synced to the account as one
 * `saved_tool_records` row (`collection = "debaterLevel"`, `client_id =
 * "progress"`). This reads those blobs, pulls `lifetimeCounts` for every
 * known activity kind, and joins the owning account so admins can see how
 * many of each action each debater has done — without a separate server-side
 * award log.
 *
 * @module lib/admin/debater-level-activity
 */
import { and, desc, eq } from "drizzle-orm";
import {
  DEBATER_ACTIVITY_KINDS,
  DEBATER_ACTIVITY_LABELS,
  type DebaterActivityKind,
} from "@debate-ai/community";
import type { getDBFromContext } from "@/lib/database/context";
import { savedToolRecords, user } from "@/lib/database/schema";

type AdminDB = Awaited<ReturnType<typeof getDBFromContext>>;

/** The tool-record collection that holds Debater Level state. */
export const DEBATER_LEVEL_COLLECTION = "debaterLevel";

/** The single progress record id written by the account-sync codec. */
export const DEBATER_LEVEL_CLIENT_ID = "progress";

export { DEBATER_ACTIVITY_KINDS, DEBATER_ACTIVITY_LABELS };
export type { DebaterActivityKind };

/** One debater's lifetime activity tallies, for the admin table. */
export interface DebaterLevelActivityRow {
  userId: string;
  name: string;
  email: string;
  totalXp: number;
  counts: Record<DebaterActivityKind, number>;
  updatedAt: string | null;
}

function emptyCounts(): Record<DebaterActivityKind, number> {
  return Object.fromEntries(DEBATER_ACTIVITY_KINDS.map((kind) => [kind, 0])) as Record<
    DebaterActivityKind,
    number
  >;
}

/**
 * Pulls a non-negative integer count per known activity kind from a progress
 * blob. Unknown keys are ignored; malformed `lifetimeCounts` become zeros.
 */
export function parseLifetimeCounts(raw: unknown): Record<DebaterActivityKind, number> {
  const counts = emptyCounts();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return counts;
  const lifetime = (raw as { lifetimeCounts?: unknown }).lifetimeCounts;
  if (!lifetime || typeof lifetime !== "object" || Array.isArray(lifetime)) return counts;
  for (const kind of DEBATER_ACTIVITY_KINDS) {
    const value = (lifetime as Record<string, unknown>)[kind];
    if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
      counts[kind] = Math.floor(value);
    }
  }
  return counts;
}

function parseTotalXp(raw: unknown): number {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return 0;
  const xp = (raw as { totalXp?: unknown }).totalXp;
  return typeof xp === "number" && Number.isFinite(xp) && xp >= 0 ? Math.floor(xp) : 0;
}

/**
 * Every account that has synced Debater Level progress, newest updates first.
 * Accounts with no progress row are omitted — they have nothing to show yet.
 */
export async function loadDebaterLevelActivity(db: AdminDB): Promise<DebaterLevelActivityRow[]> {
  const rows = await db
    .select({
      userId: user.id,
      name: user.name,
      email: user.email,
      data: savedToolRecords.data,
      updatedAt: savedToolRecords.updatedAt,
    })
    .from(savedToolRecords)
    .innerJoin(user, eq(user.id, savedToolRecords.userId))
    .where(
      and(
        eq(savedToolRecords.collection, DEBATER_LEVEL_COLLECTION),
        eq(savedToolRecords.clientId, DEBATER_LEVEL_CLIENT_ID),
      ),
    )
    .orderBy(desc(savedToolRecords.updatedAt));

  const out: DebaterLevelActivityRow[] = rows.map(
    (row: {
      userId: string;
      name: string;
      email: string;
      data: string;
      updatedAt: Date | null;
    }) => {
      let parsed: unknown = null;
      try {
        parsed = JSON.parse(row.data);
      } catch {
        parsed = null;
      }
      return {
        userId: row.userId,
        name: row.name,
        email: row.email,
        totalXp: parseTotalXp(parsed),
        counts: parseLifetimeCounts(parsed),
        updatedAt: row.updatedAt ? row.updatedAt.toISOString() : null,
      };
    },
  );
  return out.sort((a: DebaterLevelActivityRow, b: DebaterLevelActivityRow) => b.totalXp - a.totalXp);
}
