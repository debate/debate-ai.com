/**
 * @fileoverview Rank movement for the rankings tables: how many places a team
 * or school moved since the baseline list (last month's saved rankings, or the
 * most recent earlier save; see `rankBaseline.ts`).
 * @module leaderboard/rankChange
 */

/**
 * Places moved since the baseline: positive moved up (`+8`), negative dropped
 * (`-4`), `0` held its spot, `null` was not ranked then (shown blank).
 */
export type RankChange = number | null

/** Rank changes keyed by {@link teamRankChangeKey} or {@link schoolRankChangeKey}. */
export type RankChanges = ReadonlyMap<string, RankChange>

/** Lower-cases, strips punctuation and collapses spaces so spellings line up across saves. */
function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9&\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
}

/** Key matching a school across saves. */
export function schoolRankChangeKey(row: { school: string }): string {
  return normalize(row.school)
}

/**
 * Key matching a team (or LD debater) across saves: its school plus its
 * names, with the partners in a fixed order so "Smith & Lee" matches "Lee & Smith".
 */
export function teamRankChangeKey(entry: { school: string; name: string }): string {
  const names = normalize(entry.name)
    .split(/\s*&\s*/)
    .filter(Boolean)
    .sort()
    .join(" & ")
  return `${normalize(entry.school)}\u0000${names}`
}

/**
 * Compares current ranks with the baseline's. Every current row gets an
 * entry: baseline rank minus current rank, or `null` when it was not ranked then.
 * A key listed twice keeps its first (best) rank, since rows arrive in rank order.
 *
 * @param current - The current rows.
 * @param previous - The baseline rows.
 * @param keyOf - Matches a row across saves ({@link teamRankChangeKey} or {@link schoolRankChangeKey}).
 */
export function buildRankChanges<T extends { rank: number }>(
  current: readonly T[],
  previous: readonly T[],
  keyOf: (row: T) => string,
): Map<string, RankChange> {
  const before = new Map<string, number>()
  for (const row of previous) {
    const key = keyOf(row)
    const seen = before.get(key)
    if (seen === undefined || row.rank < seen) before.set(key, row.rank)
  }
  const changes = new Map<string, RankChange>()
  for (const row of current) {
    const key = keyOf(row)
    if (changes.has(key)) continue
    const lastRank = before.get(key)
    changes.set(key, lastRank === undefined ? null : lastRank - row.rank)
  }
  return changes
}

/** Each debater's surname in a team name (`"Smith & Lee"`, or an LD debater's full name): the last word of each part. */
function surnames(name: string): string[] {
  return normalize(name)
    .split(/\s*&\s*/)
    .map((part) => part.split(" ").pop() ?? "")
    .filter(Boolean)
}

/**
 * {@link buildRankChanges} for teams, falling back to the debaters when the
 * pairing is new (a partner change since the baseline). A team whose exact
 * pairing was in the baseline keeps that rank. Otherwise each debater is
 * looked up by surname and school anywhere in the baseline (on whatever team
 * they were on), taking their best rank; the team's prior rank is the average
 * of the debaters found, or the one debater's rank when only one is. Only a
 * team with no debater found reads as `null` (blank).
 *
 * @param current - The current team rows.
 * @param previous - The baseline team rows.
 */
export function buildTeamRankChanges<T extends { rank: number; school: string; name: string }>(
  current: readonly T[],
  previous: readonly T[],
): Map<string, RankChange> {
  const changes = buildRankChanges(current, previous, teamRankChangeKey)
  const debaterRank = new Map<string, number>()
  for (const row of previous) {
    const school = normalize(row.school)
    for (const surname of surnames(row.name)) {
      const key = `${school}\u0000${surname}`
      const seen = debaterRank.get(key)
      if (seen === undefined || row.rank < seen) debaterRank.set(key, row.rank)
    }
  }
  for (const row of current) {
    const key = teamRankChangeKey(row)
    if (changes.get(key) !== null) continue
    const school = normalize(row.school)
    const ranks = [...new Set(surnames(row.name))]
      .map((surname) => debaterRank.get(`${school}\u0000${surname}`))
      .filter((rank): rank is number => rank !== undefined)
    if (ranks.length === 0) continue
    const priorRank = Math.round(ranks.reduce((sum, rank) => sum + rank, 0) / ranks.length)
    changes.set(key, priorRank - row.rank)
  }
  return changes
}

/**
 * Text for a rank change: `"+8"`, `"-4"`, `"0"`, or `""` (blank) when it was not ranked then.
 *
 * @param change - From {@link buildRankChanges}.
 */
export function formatRankChange(change: RankChange): string {
  if (change === null) return ""
  if (change > 0) return `+${change}`
  return String(change)
}

/** Tooltip text for the change column header when no saved baseline's date is at hand. */
export const RANK_CHANGE_TOOLTIP =
  "Places moved since last month's rankings (or last available): +8 moved up eight places, -4 dropped four. Blank means not ranked then."

/** Tooltip text for the team tables' change column, which credits re-paired debaters' past ranks. */
export const TEAM_RANK_CHANGE_TOOLTIP =
  "Places moved since last month's rankings (or last available): +8 moved up eight places, -4 dropped four. A team with a new partner is compared with the average of its debaters' best ranks then (matched by last name and school). Blank means not ranked then."
