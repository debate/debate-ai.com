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
 *   → `?export=kind&kind=<kind>`;
 * - a SQL tool whose data has its own exporter (Prediction Markets' wallet
 *   and bets, account notifications, contacts, the file market, Practice Debates' several lists), listed in {@link TOOL_EXPORT_MODES} →
 *   `?export=<mode>`.
 *
 * - a synced tool that also keeps SQL rows (the main items of a
 *   `TOOL_SQL_ALONGSIDE` tool — Reason Editor documents, practice debates vs
 *   AI, judge decisions, flows and rounds — or a "More saved work" table —
 *   Prep's briefings, outcome charts, best-card comments, opponent
 *   personas…), listed in
 *   {@link TOOL_SQL_BUNDLE_KEYS} → the collections plus `&kind=<kind>` and
 *   `&table=<key>` for each SQL list, all in one file.
 *
 * A tool that keeps data in SQL the link can't add ({@link TOOLS_WITH_UNEXPORTED_SQL},
 * or a `TOOL_SQL_ALONGSIDE` tool with no bundle) gets none: a file with only
 * part of a tool's data would read as the whole of it, and Settings → Privacy
 * → Download everything covers it.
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
 * SQL tools whose data has its own export mode on the account endpoint (not a
 * work kind or a "More saved work" table), keyed by exact path; the value is
 * the `export` parameter. `/practice/predictions` → the caller's play-money
 * wallet and bets (`saved-predictions.ts` in the app); `/notifications` → the
 * caller's account notifications (`saved-notifications.ts`);
 * `/practice/debates` (page skips the header Download) → everything Practice Debates keeps (drill sets, online
 * debates, topic notes, rebuttal drills, partner profile, judge pool listing;
 * `exportOwnPracticeDebates` in `saved-data-items.ts`); `/contacts` → the
 * caller's contacts, requests, blocks and contact groups (`saved-contacts.ts`);
 * `/research/market` → the caller's file market wallet, ledger, listings,
 * purchases, research publishers and publisher subscriptions
 * (`saved-file-market.ts`). The app's
 * `settings-saved-data-predictions-export-route.test.ts` checks the route
 * answers each mode.
 */
export const TOOL_EXPORT_MODES: Readonly<Record<string, string>> = {
  "/practice/predictions": "predictions",
  "/notifications": "notifications",
  "/practice/debates": "practiceDebates",
  "/contacts": "contacts",
  "/research/market": "fileMarket",
}

/** The SQL lists a synced tool keeps besides its collections: work kinds (`ITEM_KINDS`) and "More saved work" tables (`SAVED_SQL_TOOLS` keys). */
export interface ToolSqlBundle {
  kinds?: readonly string[]
  tables?: readonly string[]
}

/**
 * Synced tools that also keep SQL rows linked to the user, keyed by exact
 * path; the value names every work kind and "More saved work" table that
 * path owns, so the header Download holds all of the tool's data. Pages that
 * show the same collections (`/research?section=level`, `/research/agents`,
 * the shared cards hub's pages) get the same bundle. The app's
 * `saved-data-tool-storage.test.ts` checks each key belongs to that path and
 * fails when a tool page's link leaves one of its SQL lists out.
 */
export const TOOL_SQL_BUNDLE_KEYS: Readonly<Record<string, ToolSqlBundle>> = {
  "/reason-editor": { kinds: ["docs"], tables: ["quickCards", "learnDecks", "learnCards"] },
  "/debate": { kinds: ["flows", "rounds"] },
  "/practice/versus-ai": { kinds: ["practiceRounds"], tables: ["customOpponentPersonas"] },
  "/practice/judge-decision": { kinds: ["judgeDecisions"] },
  "/research": { tables: ["roundPairings", "strategyRecommendations", "coachMaterials", "sprintSessions"] },
  "/coaching/outcomes": { tables: ["counselPanelAssessments"] },
  "/research/cards/best-card": { tables: ["dailyBestCardComments"] },
}

/**
 * Paths that own a `SAVED_SQL_TOOLS` table no bundle covers, so no Download
 * is offered there (nor on pages sharing their collections). Empty today:
 * opponent personas, once filed under `/practice`, belong to the page that
 * builds them (`/practice/versus-ai`, where `/practice` redirects) and ride in
 * its bundle. Kept so a table added before its exporter can't silently get a
 * partial file.
 */
export const TOOLS_WITH_UNEXPORTED_SQL: readonly string[] = []

function path(href: string): string {
  return href.split("?")[0]
}

/** The first collection of each listed tool; collections belong to one route, so this identifies its group. */
function firstCollection(href: string): string | null {
  const storage = resolveToolStorage(href)
  return storage?.kind === "synced" ? (storage.collections[0] ?? null) : null
}

/** The bundle for `target`: its own entry, else the entry of a tool whose collections it shows. */
function bundleFor(target: string, first: string): ToolSqlBundle | null {
  const own = TOOL_SQL_BUNDLE_KEYS[target]
  if (own) return own
  for (const [href, bundle] of Object.entries(TOOL_SQL_BUNDLE_KEYS)) {
    if (firstCollection(href) === first) return bundle
  }
  return null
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
    if (kind) return `${SAVED_DATA_EXPORT_PATH}?export=kind&kind=${encodeURIComponent(kind)}`
    const mode = TOOL_EXPORT_MODES[target]
    return mode ? `${SAVED_DATA_EXPORT_PATH}?export=${encodeURIComponent(mode)}` : null
  }
  if (storage.kind !== "synced" || storage.collections.length === 0) return null
  const first = storage.collections[0]
  if (TOOLS_WITH_UNEXPORTED_SQL.some((excluded) => excluded === target || firstCollection(excluded) === first)) return null
  const bundle = bundleFor(target, first)
  if (storage.sql && !bundle) return null
  const params = new URLSearchParams({ export: "tool" })
  for (const collection of storage.collections) params.append("collection", collection)
  for (const kind of bundle?.kinds ?? []) params.append("kind", kind)
  for (const table of bundle?.tables ?? []) params.append("table", table)
  if (name?.trim()) params.set("name", name.trim())
  return `${SAVED_DATA_EXPORT_PATH}?${params.toString()}`
}
