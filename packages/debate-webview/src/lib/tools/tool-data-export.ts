/**
 * @fileoverview Which tool pages can offer a one-click download of what that
 * tool saved to the account, and the link they use.
 *
 * The account API already exports synced tool collections
 * (`GET /api/settings/saved-data?export=tool&collection=<key>`, repeated for
 * several) and one "More saved work" SQL table (`?export=sql&key=<key>`), but
 * since PR #2542 removed Settings → Saved to your account nothing linked to
 * either. A tool page's header (`ToolPageHeader` → `ToolDataDownloadLink`)
 * now offers the download itself, but only where one file holds everything
 * the tool keeps:
 *
 * - a synced tool → `?export=tool&collection=<key>` once per collection it
 *   owns, plus `&name=<tool>` for the file name;
 * - a SQL tool whose items are a single "More saved work" table, listed in
 *   {@link TOOL_SQL_EXPORT_KEYS} → `?export=sql&key=<key>`;
 * - a SQL tool whose items are a single work kind (Word Count's rounds,
 *   Speech Documents' sent speeches), listed in {@link TOOL_KIND_EXPORT_KEYS}
 *   → `?export=kind&kind=<kind>`.
 *
 * Tools that also keep data in an SQL table the link can't add get none: the
 * main items of a `TOOL_SQL_ALONGSIDE` tool (Reason Editor documents, practice
 * debates vs AI, judge decisions) or a "More saved work" table
 * ({@link TOOLS_WITH_UNEXPORTED_SQL}: Prep's briefings, Coaching's materials, outcome charts…).
 * A file with only part of a tool's data would read as the whole of it;
 * Settings → Privacy → Download everything covers those tools.
 *
 * @module lib/tools/tool-data-export
 */

import { resolveToolStorage } from "./tool-storage"

/** The account export endpoint (`apps/debate-web/app/api/settings/saved-data/route.ts`). */
export const SAVED_DATA_EXPORT_PATH = "/api/settings/saved-data"

/**
 * SQL tools whose saved items are exactly one `SAVED_SQL_TOOLS` table, keyed by
 * exact path; the value is that table's export key. The app's
 * `saved-data-tool-storage.test.ts` checks each key exists in
 * `SAVED_SQL_TOOLS` for the same tool.
 */
export const TOOL_SQL_EXPORT_KEYS: Readonly<Record<string, string>> = {
  "/coaching/standings": "tournamentResults",
}

/**
 * SQL tools whose saved items are exactly one work kind (`ITEM_KINDS` in the
 * app's `saved-data-items.ts`), keyed by exact path; the value is that kind.
 * The app's `saved-data-tool-storage.test.ts` checks each kind is a
 * `SAVED_DATA_KINDS` entry for the same tool.
 */
export const TOOL_KIND_EXPORT_KEYS: Readonly<Record<string, string>> = {
  "/word-count": "wordCountRounds",
  "/speech-documents": "speeches",
}

/**
 * Synced tools (paths) that also own a `SAVED_SQL_TOOLS` table, so their
 * synced collections alone are not everything they keep. Every page showing
 * the same collections (`/research?section=level`, `/research/agents`, the
 * shared cards hub's pages) is left out with them. The app's
 * `saved-data-tool-storage.test.ts` fails when a `SAVED_SQL_TOOLS` table's
 * tool is missing here and not covered another way.
 */
export const TOOLS_WITH_UNEXPORTED_SQL: readonly string[] = [
  "/research",
  "/coaching",
  "/coaching/outcomes",
  "/practice",
  "/research/cards/best-card",
]

function path(href: string): string {
  return href.split("?")[0]
}

/** The first collection of each excluded tool; collections belong to one route, so this identifies its group. */
function excludedCollection(): Set<string> {
  const out = new Set<string>()
  for (const excluded of TOOLS_WITH_UNEXPORTED_SQL) {
    const storage = resolveToolStorage(excluded)
    if (storage?.kind === "synced" && storage.collections[0]) out.add(storage.collections[0])
  }
  return out
}

/**
 * The download link for everything the tool at `href` saves to the account,
 * or `null` when no single export covers it (see the module note). `name`
 * (the tool's title) names a synced tool's file.
 */
export function toolDataExportHref(href: string, name?: string): string | null {
  const target = path(href)
  const storage = resolveToolStorage(target)
  if (!storage) return null
  if (storage.kind === "sql") {
    const key = TOOL_SQL_EXPORT_KEYS[target]
    if (key) return `${SAVED_DATA_EXPORT_PATH}?export=sql&key=${encodeURIComponent(key)}`
    const kind = TOOL_KIND_EXPORT_KEYS[target]
    return kind ? `${SAVED_DATA_EXPORT_PATH}?export=kind&kind=${encodeURIComponent(kind)}` : null
  }
  if (storage.kind !== "synced" || storage.sql || storage.collections.length === 0) return null
  if (TOOLS_WITH_UNEXPORTED_SQL.includes(target) || excludedCollection().has(storage.collections[0])) return null
  const params = new URLSearchParams({ export: "tool" })
  for (const collection of storage.collections) params.append("collection", collection)
  if (name?.trim()) params.set("name", name.trim())
  return `${SAVED_DATA_EXPORT_PATH}?${params.toString()}`
}
