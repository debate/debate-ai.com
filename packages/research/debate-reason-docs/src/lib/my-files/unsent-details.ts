"use client"

/**
 * Renames and moves the account hasn't confirmed yet, kept on this device so
 * they outlive the tab. (`unsent-saves.ts` does the same for a file's text.)
 *
 * The save queue holds them in memory, and every load replaces the tree with
 * the account's rows, so a rename whose save failed, or that the closing tab
 * couldn't send, used to be undone by the next visit.
 *
 * Each one is written to `localStorage` as it is made, with every value the
 * account may have held before it: the last confirmed one, then any sent
 * without an answer yet. The next load compares them with the account's row
 * ({@link settleUnsentDetails}): if the account holds something else, another
 * device has changed it since, and that one stands.
 *
 * Nothing here throws: with storage blocked, an unsent change lives only in
 * its tab.
 *
 * @module lib/my-files/unsent-details
 */

import type { ReasonDocument } from "../../docs/types"

/** The row fields kept here. */
export interface DocumentDetails {
  title?: string
  parentId?: number | null
}

type Field = keyof DocumentDetails
const FIELDS: readonly Field[] = ["title", "parentId"]

interface Change<T> {
  value: T
  /** What the account may hold if it doesn't have `value`, confirmed one first. */
  replaces: T[]
}

/** One file's or folder's unconfirmed rename and move. */
export interface UnsentDetails {
  /** The document's id. */
  id: number
  /** The account it belongs to. */
  owner: string
  title?: Change<string>
  parentId?: Change<number | null>
}

/** `localStorage` key prefix, by document id. */
const UNSENT_DETAILS_PREFIX = "debate-ai:my-files:unsent-details:"

/** Most `replaces` values kept: the confirmed one and the latest sent. */
const MAX_REPLACES = 8

/** The value as the server stores it (`PUT /api/doc/documents/:id`). */
function stored(field: Field, value: string | number | null): string | number | null {
  return field === "title" ? String(value).trim() || "Untitled" : value
}

function same(field: Field, a: string | number | null, b: string | number | null): boolean {
  return stored(field, a) === stored(field, b)
}

function isChange(value: unknown, isValue: (v: unknown) => boolean): boolean {
  const change = value as Partial<Change<unknown>> | null | undefined
  return change != null && isValue(change.value) && Array.isArray(change.replaces) && change.replaces.every(isValue)
}

function parse(raw: string | null): UnsentDetails | null {
  let entry: Partial<UnsentDetails> | null
  try {
    entry = JSON.parse(raw ?? "null") as Partial<UnsentDetails> | null
  } catch {
    return null
  }
  if (typeof entry?.id !== "number" || typeof entry.owner !== "string") return null
  const { id, owner, title, parentId } = entry
  const parsed: UnsentDetails = { id, owner }
  if (isChange(title, (v) => typeof v === "string")) parsed.title = title
  if (isChange(parentId, (v) => v === null || typeof v === "number")) parsed.parentId = parentId
  return parsed.title || parsed.parentId ? parsed : null
}

function read(id: number): UnsentDetails | null {
  try {
    return parse(localStorage.getItem(`${UNSENT_DETAILS_PREFIX}${id}`))
  } catch {
    return null
  }
}

function write(entry: UnsentDetails): void {
  try {
    const key = `${UNSENT_DETAILS_PREFIX}${entry.id}`
    if (entry.title || entry.parentId) localStorage.setItem(key, JSON.stringify(entry))
    else localStorage.removeItem(key)
  } catch {
    // Storage full or blocked: the tab still holds the change.
  }
}

/** `owner`'s unsent renames and moves, by document id. `null` (the session is
 *  still loading) reads every account's: check `owner` before sending one. */
export function getUnsentDetails(owner: string | null): Map<number, UnsentDetails> {
  const entries = new Map<number, UnsentDetails>()
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (!key?.startsWith(UNSENT_DETAILS_PREFIX)) continue
      const entry = parse(localStorage.getItem(key))
      if (entry && (owner === null || entry.owner === owner)) entries.set(entry.id, entry)
    }
  } catch {
    // Storage blocked.
  }
  return entries
}

/** Keep a rename or move of `row`, which still holds the value before it. */
export function keepUnsentDetails(owner: string, row: DocumentDetails & { id: number }, change: DocumentDetails): void {
  const kept = read(row.id)
  const entry: UnsentDetails = kept?.owner === owner ? kept : { id: row.id, owner }
  if (change.title !== undefined) {
    entry.title = { value: change.title, replaces: entry.title?.replaces ?? [row.title ?? ""] }
  }
  if (change.parentId !== undefined) {
    entry.parentId = { value: change.parentId, replaces: entry.parentId?.replaces ?? [row.parentId ?? null] }
  }
  write(entry)
}

/** Note that `sent` is on its way: if its answer is lost, the account may hold
 *  it, and a later change must not take it for another device's. */
export function noteDetailsSent(id: number, sent: DocumentDetails): void {
  const entry = read(id)
  if (!entry) return
  const add = <T extends string | number | null>(field: Field, change: Change<T> | undefined, value: T | undefined) => {
    if (!change || value === undefined || change.replaces.some((v) => same(field, v, value))) return
    const [confirmed, ...unanswered] = change.replaces
    change.replaces = [...(confirmed === undefined ? [] : [confirmed]), ...unanswered.slice(-(MAX_REPLACES - 2)), value]
  }
  add("title", entry.title, sent.title)
  add("parentId", entry.parentId, sent.parentId)
  write(entry)
}

/** The account confirmed `saved`: forget it, or, when a newer change is still
 *  waiting, note it as what that one replaces. */
export function confirmDetails(id: number, saved: DocumentDetails): void {
  const entry = read(id)
  if (!entry) return
  if (entry.title && saved.title !== undefined) {
    if (same("title", entry.title.value, saved.title)) delete entry.title
    else entry.title.replaces = [saved.title]
  }
  if (entry.parentId && saved.parentId !== undefined) {
    if (entry.parentId.value === saved.parentId) delete entry.parentId
    else entry.parentId.replaces = [saved.parentId]
  }
  write(entry)
}

/** Forget `fields` of a file's unsent changes, or all of them: the server
 *  refused them, or the file is gone. */
export function forgetUnsentDetails(id: number, fields: readonly string[] = FIELDS): void {
  const entry = read(id)
  if (!entry) return
  for (const field of FIELDS) if (fields.includes(field)) delete entry[field]
  write(entry)
}

/** `rows` with each unsent rename and move in place of the older value. */
export function withUnsentDetails<T extends ReasonDocument>(
  rows: readonly T[],
  unsent: ReadonlyMap<number, UnsentDetails>,
): T[] {
  return rows.map((row) => {
    const entry = unsent.get(row.id)
    if (!entry) return row
    return {
      ...row,
      ...(entry.title ? { title: entry.title.value } : {}),
      ...(entry.parentId ? { parentId: entry.parentId.value } : {}),
    }
  })
}

/**
 * Drops the unsent changes the account's `rows` have settled: the account
 * already holds the value, or holds one this device never saw, which another
 * device set since. `isWaiting` says a change is queued in this tab; those
 * stay, because `rows` may be older than they are. So do changes to files that
 * aren't in `rows`, which may be a partial list.
 */
export function settleUnsentDetails(
  rows: readonly Pick<ReasonDocument, "id" | "title" | "parentId">[],
  unsent: ReadonlyMap<number, UnsentDetails>,
  isWaiting: (id: number, field: Field) => boolean,
): void {
  if (unsent.size === 0) return
  for (const row of rows) {
    const entry = unsent.get(row.id)
    if (!entry) continue
    const settled = FIELDS.filter((field) => {
      const change = entry[field]
      if (!change || isWaiting(row.id, field)) return false
      const held = field === "title" ? row.title : (row.parentId ?? null)
      return same(field, change.value, held) || !change.replaces.some((v) => same(field, v, held))
    })
    if (settled.length > 0) forgetUnsentDetails(row.id, settled)
  }
}
