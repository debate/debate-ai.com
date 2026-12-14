/**
 * @fileoverview Settings → Saved to your account → **Online debates**: the
 * Online Challenges rounds (`debate_challenges`, Practice Debates →
 * Challenges) a user sent or was challenged into, listed one by one and
 * exported under their account.
 *
 * `debate_challenges` isn't one of the `ITEM_KINDS` tables: a challenge
 * belongs to two people (`challenger_id` and `opponent_id`), its rows have a
 * text `id`, and the table is created on first use of the board
 * (`ensureDebateChallengeTables`), not at bootstrap. So it gets its own reads
 * here, and every read answers "nothing saved" when the table can't be
 * created or read rather than failing the whole Settings section.
 *
 * What leaves the account is only the caller's seat — their side, their own
 * speeches and (when they sent it) their note — plus the round's shared facts
 * (format, resolution, status, the decision). The other debater's id and
 * speeches are never exported; `opponentKind` says whether it was a person or
 * the AI.
 *
 * Read-only from Settings: a challenge is answered, declined, cancelled or
 * conceded on the board, and a finished one stays on both debaters' records.
 * **Restore from export…** doesn't write challenges back; the export file
 * keeps them.
 *
 * Kept free of imports from the other `saved-data` modules (types aside) so
 * they can import it without a cycle.
 */

import { and, asc, desc, eq, or } from "drizzle-orm";
import type { getDBFromContext } from "@/lib/database/context";
import { debateChallenges } from "@/lib/database/schema";
import { ensureDebateChallengeTables } from "@/lib/debate-challenges/ensure-tables";
import { buildChallengeOpenHref } from "@debate-ai/practice-rounds/src/debate-challenges/links";
import { CHALLENGE_FORMATS } from "@debate-ai/practice-rounds/src/debate-challenges/types";
import type { SavedItem, SavedItemExport, SavedItemsPage } from "./saved-data-items";

type AccountDB = Awaited<ReturnType<typeof getDBFromContext>>;

type ChallengeRow = typeof debateChallenges.$inferSelect;

/** The work kind online debates use in Settings, the Manage route and Export all. */
export const ONLINE_DEBATES_KEY = "onlineDebates";

/** The challenges board: the summary row's link. Each listed debate links its own challenge ({@link onlineDebateHref}). */
export const ONLINE_DEBATES_HREF = "/practice/debates?section=challenges";

/**
 * Where one listed online debate opens: the board with that challenge
 * outlined, expanded and scrolled to (`buildChallengeOpenHref`, the link
 * every challenge notification carries).
 */
export function onlineDebateHref(id: string): string {
  return buildChallengeOpenHref(id);
}

/** A Manage-list page of online debates: the other lists' shape, with the challenge's own text id. */
export type OnlineDebatesPage = Omit<SavedItemsPage, "items"> & { items: Array<Omit<SavedItem, "id"> & { id: string }> };

/** Longest list title for an online debate; longer text is clipped with "…" (matches `SQL_TOOL_TITLE_MAX`). */
export const ONLINE_DEBATE_TITLE_MAX = 80;

/** Most challenges one Manage search reads; titles are built from several columns, so the filter runs in memory. */
export const ONLINE_DEBATE_SEARCH_SCAN_MAX = 2000;

/** Whether `error` says `debate_challenges` doesn't exist (the board was never opened and the guard couldn't create it). */
export function isMissingDebateChallengesTable(error: unknown): boolean {
  const seen = new Set<unknown>();
  let current: unknown = error;
  while (current && typeof current === "object" && !seen.has(current)) {
    seen.add(current);
    const message = (current as { message?: unknown }).message;
    if (typeof message === "string" && /no such table:?\s*"?debate_challenges/i.test(message)) return true;
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}

/**
 * Runs a read after making sure the table exists (as every challenge route
 * does), answering `empty` when it still doesn't; any other error is rethrown.
 */
async function orEmpty<T>(db: AccountDB, read: () => Promise<T>, empty: T): Promise<T> {
  try {
    await ensureDebateChallengeTables(db);
  } catch {
    // The read below decides: a missing table answers `empty`, anything else surfaces.
  }
  try {
    return await read();
  } catch (error) {
    if (isMissingDebateChallengesTable(error)) return empty;
    throw error;
  }
}

/** Challenges `userId` is in, on either seat. */
const ownChallenge = (userId: string) => or(eq(debateChallenges.challengerId, userId), eq(debateChallenges.opponentId, userId));

const oneLine = (value: string | null | undefined): string => (value ?? "").replace(/\s+/g, " ").trim();

const clip = (value: string): string =>
  value.length > ONLINE_DEBATE_TITLE_MAX ? `${value.slice(0, ONLINE_DEBATE_TITLE_MAX - 1).trimEnd()}…` : value;

/** The side `userId` debates: the challenger's pick, or the other one for the opponent. */
export function onlineDebateSide(challenge: Pick<ChallengeRow, "challengerId" | "challengerSide">, userId: string): "aff" | "neg" {
  const challengerSide = challenge.challengerSide === "neg" ? "neg" : "aff";
  if (challenge.challengerId === userId) return challengerSide;
  return challengerSide === "aff" ? "neg" : "aff";
}

/** The format's display name, or the stored id for a format the board no longer offers. */
function formatLabel(format: string): string {
  return CHALLENGE_FORMATS.find((f) => f.id === format)?.label ?? (oneLine(format) || "Debate");
}

/** Where a challenge stands for `userId` on `side`: Won / Lost once decided, otherwise its board status. */
function statusLabel(challenge: Pick<ChallengeRow, "status" | "winnerSide" | "challengerId">, side: "aff" | "neg", userId: string): string {
  switch (challenge.status) {
    case "pending":
      return challenge.challengerId === userId ? "Waiting for a reply" : "Challenge received";
    case "active":
      return "In progress";
    case "judging":
      return "Judging";
    case "declined":
      return "Declined";
    case "cancelled":
      return "Cancelled";
    case "expired":
      return "Expired";
    case "complete":
      if (challenge.winnerSide === side) return "Won";
      if (challenge.winnerSide === "aff" || challenge.winnerSide === "neg") return "Lost";
      return "Complete";
    default:
      return oneLine(challenge.status) || "Debate";
  }
}

/**
 * Title for one online debate as `userId` sees it: format, resolution, their
 * side and where it stands — "Public Forum: Resolved: … · Neg · Won vs AI".
 * Clipped to {@link ONLINE_DEBATE_TITLE_MAX}.
 */
export function onlineDebateTitle(
  challenge: Pick<ChallengeRow, "format" | "topic" | "challengerId" | "challengerSide" | "status" | "winnerSide" | "opponentKind">,
  userId: string,
): string {
  const side = onlineDebateSide(challenge, userId);
  const topic = oneLine(challenge.topic);
  const head = topic ? `${formatLabel(challenge.format)}: ${topic}` : formatLabel(challenge.format);
  const vsAi = challenge.opponentKind === "ai" ? " vs AI" : "";
  return clip(`${head} · ${side === "aff" ? "Aff" : "Neg"} · ${statusLabel(challenge, side, userId)}${vsAi}`);
}

const iso = (value: Date | null | undefined): string | null => (value instanceof Date ? value.toISOString() : null);

/** The caller's own speeches from the stored JSON, in order; malformed JSON or entries read as none. */
function ownSpeeches(raw: string, userId: string): Array<{ side: string; text: string; submittedAt: number | null }> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const out: Array<{ side: string; text: string; submittedAt: number | null }> = [];
  for (const entry of parsed) {
    if (!entry || typeof entry !== "object") continue;
    const speech = entry as Record<string, unknown>;
    if (speech.authorId !== userId || typeof speech.text !== "string") continue;
    out.push({
      side: typeof speech.side === "string" ? speech.side : "",
      text: speech.text,
      submittedAt: typeof speech.submittedAt === "number" && Number.isFinite(speech.submittedAt) ? speech.submittedAt : null,
    });
  }
  return out;
}

/**
 * An online debate as it appears in `userId`'s export: the round and its
 * outcome, and only their own seat (`yourSide`, `yourSpeeches`, and `note`
 * when they sent the challenge). The other debater's id and speeches are left
 * out; `opponentKind` and `aiLevel` say whether it was a person or the AI.
 */
export function onlineDebateExportRow(challenge: ChallengeRow, userId: string): Record<string, unknown> {
  const startedByYou = challenge.challengerId === userId;
  return {
    id: challenge.id,
    format: challenge.format,
    topic: challenge.topic,
    startedByYou,
    yourSide: onlineDebateSide(challenge, userId),
    opponentKind: challenge.opponentKind,
    aiLevel: challenge.aiLevel,
    note: startedByYou ? challenge.note : "",
    status: challenge.status,
    yourSpeeches: ownSpeeches(challenge.speeches, userId),
    winnerSide: challenge.winnerSide,
    decisionMethod: challenge.decisionMethod,
    decision: challenge.decision,
    createdAt: iso(challenge.createdAt),
    updatedAt: iso(challenge.updatedAt),
    completedAt: iso(challenge.completedAt),
  };
}

/**
 * One most-recently-updated-first page of the caller's online debates for the
 * Manage list, in the shape of the other lists (`{ items, hasMore, deletable:
 * false }`). Each item's `id` is the challenge's own (text) id and its link
 * opens that challenge on the board ({@link onlineDebateHref}). A non-blank `query` keeps debates whose title
 * contains it, scanning the newest {@link ONLINE_DEBATE_SEARCH_SCAN_MAX}.
 * Challenges the caller isn't in are never read.
 */
export async function listOwnOnlineDebatesPage(
  db: AccountDB,
  userId: string,
  limit: number,
  offset = 0,
  query = "",
): Promise<OnlineDebatesPage> {
  const q = query.trim().toLowerCase();
  const rows = await orEmpty(
    db,
    async () => {
      const base = db.select().from(debateChallenges).where(ownChallenge(userId)).orderBy(desc(debateChallenges.updatedAt), desc(debateChallenges.id));
      return (q ? await base.limit(ONLINE_DEBATE_SEARCH_SCAN_MAX) : await base.limit(limit + 1).offset(offset)) as ChallengeRow[];
    },
    [] as ChallengeRow[],
  );
  const items = rows
    .map((row) => ({
      id: row.id,
      title: onlineDebateTitle(row, userId),
      updatedAt: (row.updatedAt instanceof Date ? row.updatedAt : new Date(0)).toISOString(),
      href: onlineDebateHref(row.id),
    }))
    .filter((item) => !q || item.title.toLowerCase().includes(q));
  const window = q ? items.slice(offset, offset + limit + 1) : items;
  return { items: window.slice(0, limit), hasMore: window.length > limit, deletable: false };
}

/** The caller's online debates, oldest first, up to `maxRows`; `truncated` says whether more were left out. */
export async function exportOwnOnlineDebateRows(
  db: AccountDB,
  userId: string,
  maxRows: number,
): Promise<{ rows: Record<string, unknown>[]; truncated: boolean }> {
  const rows = await orEmpty(
    db,
    async () =>
      (await db
        .select()
        .from(debateChallenges)
        .where(ownChallenge(userId))
        .orderBy(asc(debateChallenges.createdAt), asc(debateChallenges.id))
        .limit(maxRows + 1)) as ChallengeRow[],
    [] as ChallengeRow[],
  );
  return { rows: rows.slice(0, maxRows).map((row) => onlineDebateExportRow(row, userId)), truncated: rows.length > maxRows };
}

/**
 * One of the caller's online debates as a download for its Manage row, in
 * Export all's shape (`{ exportedAt, onlineDebates: [row] }`); `null` when it
 * doesn't exist or they aren't in it.
 */
export async function exportOwnOnlineDebate(db: AccountDB, userId: string, id: string, now = new Date()): Promise<SavedItemExport | null> {
  const [row] = await orEmpty(
    db,
    async () =>
      (await db.select().from(debateChallenges).where(and(ownChallenge(userId), eq(debateChallenges.id, id))).limit(1)) as ChallengeRow[],
    [] as ChallengeRow[],
  );
  if (!row) return null;
  const file = { exportedAt: now.toISOString(), [ONLINE_DEBATES_KEY]: [onlineDebateExportRow(row, userId)] };
  const slug = id.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40);
  return { filename: `onlineDebates-${slug}.json`, body: JSON.stringify(file, null, 2) };
}
