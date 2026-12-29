/**
 * @fileoverview The rounds a judge chose to keep. The round being written lives
 * under `ROUND_STORAGE_KEY` and never leaves the device; **Save round** copies
 * it into this list, and later edits are then saved to that copy by themselves.
 * The `flow2SavedRounds` entry of `TOOL_RECORD_COLLECTIONS`
 * (`debate-search-evidence`) syncs the list to a signed-in user's account
 * (`saved_tool_records`).
 *
 * A JSON array under {@link SAVED_ROUNDS_STORAGE_KEY}, one record per round.
 * Records this build can't read are left in place, so an older tab never drops
 * what a newer one saved.
 *
 * SSR- and corrupt-storage-safe: reads fall back to an empty list.
 *
 * @module debate-flow2/lib/saved-rounds
 */

import { type RoundState, toRound } from "./round-state"

/** localStorage key; matches the `flow2SavedRounds` catalog entry's `storageKey`. */
export const SAVED_ROUNDS_STORAGE_KEY = "flow2SavedRounds"

/** One saved round. `title` is what Settings → Saved data lists it as. */
export interface SavedRound {
  id: string
  title: string
  /** Unix ms of the last save; the newer copy wins when two devices differ. */
  updatedAt: number
  round: RoundState
}

/** What {@link saveRound} did. */
export interface SaveRoundResult {
  /** The round to keep on screen, now linked to its saved copy. */
  round: RoundState
  /** "copy" when the saved round had changed elsewhere, so this went in beside it. */
  outcome: "created" | "updated" | "copy"
}

function readRaw(): unknown[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(SAVED_ROUNDS_STORAGE_KEY) ?? "[]")
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function writeRaw(records: readonly unknown[]): boolean {
  try {
    localStorage.setItem(SAVED_ROUNDS_STORAGE_KEY, JSON.stringify(records))
    return true
  } catch {
    return false
  }
}

function recordId(record: unknown): string | null {
  const id = (record as { id?: unknown } | null)?.id
  return typeof id === "string" && id ? id : null
}

function toSavedRound(record: unknown): SavedRound | null {
  const id = recordId(record)
  if (id === null) return null
  const { title, updatedAt, round } = record as Record<string, unknown>
  const parsed = toRound(round)
  if (!parsed) return null
  return {
    id,
    title: typeof title === "string" && title.trim() ? title : savedRoundTitle(parsed),
    updatedAt: typeof updatedAt === "number" && Number.isFinite(updatedAt) ? updatedAt : 0,
    round: parsed,
  }
}

function newSavedRoundId(now: number): string {
  return `flow2-${now.toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

/** What a round is listed as: its teams, else its resolution. */
export function savedRoundTitle(round: RoundState): string {
  const pro = round.proTeam.trim()
  const con = round.conTeam.trim()
  if (pro || con) return `${pro || "Pro"} vs ${con || "Con"}`
  return round.topic.trim() || "Public Forum round"
}

/** Every readable saved round, newest first. */
export function listSavedRounds(): SavedRound[] {
  return readRaw()
    .map(toSavedRound)
    .filter((r): r is SavedRound => r !== null)
    .sort((a, b) => b.updatedAt - a.updatedAt)
}

/** The judge's own work in a round, ignoring where they are in it and how it is shown. */
function contentKey(r: RoundState): string {
  return JSON.stringify([r.topic, r.proTeam, r.conTeam, r.firstSide, r.sheets, r.notes, r.vote, r.rfd])
}

/** Whether two rounds hold the same work, wherever the judge is in each. */
export function sameWork(a: RoundState, b: RoundState): boolean {
  return contentKey(a) === contentKey(b)
}

/**
 * `round` with its work replaced by `source`'s. It stays on the same speech and
 * view, and linked to the same saved copy, so auto-save can store the result.
 */
export function withWorkOf(round: RoundState, source: RoundState): RoundState {
  const { topic, topicSource, proTeam, conTeam, firstSide, sheets, notes, vote, rfd } = source
  return { ...round, topic, topicSource, proTeam, conTeam, firstSide, sheets, notes, vote, rfd }
}

/** Whether anything beyond the prefilled resolution has been written. */
export function hasContent(round: RoundState): boolean {
  if ([round.proTeam, round.conTeam, round.notes, round.rfd].some((text) => text.trim())) return true
  if (round.vote) return true
  // `topicSource` is blank once the judge edits the prefilled resolution.
  if (round.topic.trim() && !round.topicSource) return true
  return [...round.sheets.pro, ...round.sheets.con].some((row) =>
    Object.values(row.cells).some((c) => c.text.trim() || c.dropped || c.extended || c.starred),
  )
}

/** Whether `round` holds work that no saved round has. */
export function hasUnsavedWork(round: RoundState, saved: readonly SavedRound[]): boolean {
  if (!hasContent(round)) return false
  const copy = saved.find((s) => s.id === round.savedId)
  return !copy || !sameWork(copy.round, round)
}

/** Whether the saved copy of `round` has changed since it was saved or opened here (another tab or device). */
export function savedCopyChanged(round: RoundState, saved: readonly SavedRound[]): boolean {
  const copy = saved.find((s) => s.id === round.savedId)
  return copy !== undefined && copy.updatedAt !== round.savedAt
}

/**
 * Whether `round` has edits that can go into its saved copy without asking.
 * Never true for a round the judge hasn't saved, one whose copy was deleted, one
 * whose copy changed elsewhere, or one that has been emptied.
 */
export function canAutoSave(round: RoundState, saved: readonly SavedRound[]): boolean {
  return (
    saved.some((s) => s.id === round.savedId) && !savedCopyChanged(round, saved) && hasUnsavedWork(round, saved)
  )
}

/**
 * Keeps `round` in the saved list. A round saved or opened before updates its
 * own entry, unless that entry has changed since (another tab or device), in
 * which case both are kept. A deleted entry is not revived: the round gets a
 * new id. Returns `null` when the browser wouldn't store it.
 */
export function saveRound(round: RoundState, now: number = Date.now()): SaveRoundResult | null {
  const records = readRaw()
  const existing = round.savedId ? records.find((r) => recordId(r) === round.savedId) : undefined
  const existingAt = (existing as { updatedAt?: unknown } | undefined)?.updatedAt
  const outcome = !existing ? "created" : existingAt === round.savedAt ? "updated" : "copy"
  const id = outcome === "updated" ? round.savedId! : newSavedRoundId(now)
  // Always later than the copy it replaces, even if this clock is behind.
  const updatedAt = outcome === "updated" ? Math.max(now, (round.savedAt ?? 0) + 1) : now
  const linked: RoundState = { ...round, savedId: id, savedAt: updatedAt }
  const { savedId: _id, savedAt: _at, ...content } = round
  const record: SavedRound = { id, title: savedRoundTitle(round), updatedAt, round: content }
  const next = outcome === "updated" ? records.map((r) => (r === existing ? record : r)) : [...records, record]
  return writeRaw(next) ? { round: linked, outcome } : null
}

/** A saved round as the round on screen, linked so saving again updates it. */
export function openSavedRound(saved: SavedRound): RoundState {
  return { ...saved.round, savedId: saved.id, savedAt: saved.updatedAt }
}

/** Removes a saved round. Returns whether the browser stored the change. */
export function deleteSavedRound(id: string): boolean {
  return writeRaw(readRaw().filter((record) => recordId(record) !== id))
}

/** Whether a `storage` event may have changed the list (a `null` key is `localStorage.clear()`). */
export function isSavedRoundsStorageEvent(event: Pick<StorageEvent, "key">): boolean {
  return event.key === null || event.key === SAVED_ROUNDS_STORAGE_KEY
}
