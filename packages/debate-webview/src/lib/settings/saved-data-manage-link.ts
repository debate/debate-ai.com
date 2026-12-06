/**
 * @fileoverview Links that open one Manage list in Settings → General →
 * "Saved to your account" (`components/settings/sections/SavedDataSection`).
 *
 * Before this, `/settings#saved-data` was the only way in: it scrolled to the
 * section, and the person still had to find the right row and press
 * **Manage**. `/settings?manage=<section>:<key>#saved-data` opens that row's
 * list directly, so a tool's storage row ("Where each tool saves") — or any
 * other page — can point at exactly the records it keeps in the account.
 *
 * Sections mirror the three lists the section renders:
 * - `items` — a work kind (`docs`, `flows`, `rounds`…) from `/api/settings/saved-data/[kind]`;
 * - `more` — a tool's own SQL table under **More saved work**;
 * - `tools` — a synced `saved_tool_records` collection under **Tool data**.
 *
 * Keys are matched against the loaded summary before anything opens, so this
 * parser only checks their shape; an unknown key is shown as "nothing saved".
 *
 * @module lib/settings/saved-data-manage-link
 */

/** The `/settings` query parameter that names the Manage list to open. */
export const SAVED_DATA_MANAGE_PARAM = "manage"

/** Which of the section's three lists a link opens. */
export type SavedDataManageSection = "items" | "more" | "tools"

export interface SavedDataManageTarget {
  section: SavedDataManageSection
  key: string
}

const SECTIONS: readonly SavedDataManageSection[] = ["items", "more", "tools"]

/**
 * Shape every saved-data key has today (`docs`, `flashcardDecks`,
 * `debateVideoFavorites`, `rebuttalDrills`…): starts with a letter, then
 * letters, digits, `_` or `-`, at most 64 characters.
 */
const KEY_PATTERN = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/

/** Whether `key` has the shape of a saved-data key. */
export function isSavedDataManageKey(key: string): boolean {
  return KEY_PATTERN.test(key)
}

/**
 * Reads a `?manage=` value: `<section>:<key>`, or a bare `<key>` for a work
 * kind (`?manage=docs`). Returns `null` for a missing, blank, malformed or
 * unknown-section value.
 */
export function parseSavedDataManageParam(raw: string | null | undefined): SavedDataManageTarget | null {
  if (typeof raw !== "string") return null
  const value = raw.trim()
  if (!value) return null
  const colon = value.indexOf(":")
  const section = colon === -1 ? "items" : value.slice(0, colon)
  const key = colon === -1 ? value : value.slice(colon + 1)
  if (!SECTIONS.includes(section as SavedDataManageSection)) return null
  if (!isSavedDataManageKey(key)) return null
  return { section: section as SavedDataManageSection, key }
}

/**
 * `/settings?manage=<section>:<key>#saved-data` for a target, or the plain
 * section link (`/settings#saved-data`) when the key is malformed, so a bad
 * key never produces a link the parser would reject.
 */
export function buildSavedDataManageHref(target: SavedDataManageTarget): string {
  if (!SECTIONS.includes(target.section) || !isSavedDataManageKey(target.key)) return "/settings#saved-data"
  const value = target.section === "items" ? target.key : `${target.section}:${target.key}`
  return `/settings?${SAVED_DATA_MANAGE_PARAM}=${encodeURIComponent(value)}#saved-data`
}
