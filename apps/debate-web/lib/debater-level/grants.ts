/**
 * @fileoverview Pending Debater Level XP grants — wiki team sync credits both
 * partners by name; signed-in users claim matching grants into their local
 * Debater Level store.
 *
 * @module lib/debater-level/grants
 */
import { and, eq, inArray, isNull } from "drizzle-orm";
import type { getDBFromContext } from "@/lib/database/context";
import { debaterXpGrants } from "@/lib/database/schema";
import { ensureDebaterXpGrantTables } from "./ensure-tables";
import { claimNameKeysForDisplayName, foldDebaterNameKey, foldSchoolKey } from "./name-key";

type Database = Awaited<ReturnType<typeof getDBFromContext>>;

export const WIKI_TEAM_SYNC_SOURCE = "wiki_team_sync";
export const WIKI_CARD_SYNCED_KIND = "wiki_card_synced";

export interface PendingDebaterXpGrant {
  id: string;
  recipientNameKey: string;
  schoolKey: string;
  source: string;
  sourceId: string;
  activityKind: string;
  xp: number;
  label: string;
}

function newGrantId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return `g${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Creates one pending XP grant per partner for a wiki-synced team page.
 * Idempotent on `(source, sourceId, recipientNameKey)`.
 *
 * @returns How many new grant rows were inserted (conflicts count as 0).
 */
export async function grantWikiTeamCardXp(
  db: Database,
  input: {
    pageId: string;
    school: string;
    teamLabel: string;
    debaters: readonly string[];
    citeCount: number;
  },
): Promise<number> {
  if (input.citeCount <= 0 || input.debaters.length === 0) return 0;
  await ensureDebaterXpGrantTables(db);

  const schoolKey = foldSchoolKey(input.school);
  const label = `Wiki cards synced · ${input.teamLabel || input.pageId}`.slice(0, 200);
  let inserted = 0;

  for (const debater of input.debaters) {
    const recipientNameKey = foldDebaterNameKey(debater);
    if (!recipientNameKey) continue;
    try {
      await db.insert(debaterXpGrants).values({
        id: newGrantId(),
        recipientNameKey,
        schoolKey,
        source: WIKI_TEAM_SYNC_SOURCE,
        sourceId: input.pageId,
        activityKind: WIKI_CARD_SYNCED_KIND,
        xp: 1,
        label,
        createdAt: new Date(),
      });
      inserted += 1;
    } catch {
      // Unique (source, source_id, recipient) — already granted for this page.
    }
  }
  return inserted;
}

/** Unclaimed grants whose recipient key matches the signed-in user's name. */
export async function listClaimableDebaterXpGrants(
  db: Database,
  displayName: string,
): Promise<PendingDebaterXpGrant[]> {
  const keys = claimNameKeysForDisplayName(displayName);
  if (keys.length === 0) return [];
  await ensureDebaterXpGrantTables(db);

  const rows = await db
    .select({
      id: debaterXpGrants.id,
      recipientNameKey: debaterXpGrants.recipientNameKey,
      schoolKey: debaterXpGrants.schoolKey,
      source: debaterXpGrants.source,
      sourceId: debaterXpGrants.sourceId,
      activityKind: debaterXpGrants.activityKind,
      xp: debaterXpGrants.xp,
      label: debaterXpGrants.label,
    })
    .from(debaterXpGrants)
    .where(and(inArray(debaterXpGrants.recipientNameKey, keys), isNull(debaterXpGrants.claimedByUserId)))
    .limit(50);

  return rows;
}

/**
 * Marks grants claimed by `userId`. Only unclaimed rows whose recipient key
 * matches the user's display name are updated.
 *
 * @returns The grants that were claimed (caller records Debater Level XP).
 */
export async function claimDebaterXpGrants(
  db: Database,
  userId: string,
  displayName: string,
  grantIds: readonly string[],
): Promise<PendingDebaterXpGrant[]> {
  const ids = [...new Set(grantIds.filter((id) => typeof id === "string" && id.trim() !== ""))].slice(0, 50);
  if (ids.length === 0) return [];
  const keys = claimNameKeysForDisplayName(displayName);
  if (keys.length === 0) return [];
  await ensureDebaterXpGrantTables(db);

  const rows = await db
    .select({
      id: debaterXpGrants.id,
      recipientNameKey: debaterXpGrants.recipientNameKey,
      schoolKey: debaterXpGrants.schoolKey,
      source: debaterXpGrants.source,
      sourceId: debaterXpGrants.sourceId,
      activityKind: debaterXpGrants.activityKind,
      xp: debaterXpGrants.xp,
      label: debaterXpGrants.label,
    })
    .from(debaterXpGrants)
    .where(
      and(
        inArray(debaterXpGrants.id, ids),
        inArray(debaterXpGrants.recipientNameKey, keys),
        isNull(debaterXpGrants.claimedByUserId),
      ),
    );

  if (rows.length === 0) return [];
  const now = new Date();
  for (const row of rows) {
    await db
      .update(debaterXpGrants)
      .set({ claimedByUserId: userId, claimedAt: now })
      .where(and(eq(debaterXpGrants.id, row.id), isNull(debaterXpGrants.claimedByUserId)));
  }
  return rows;
}
