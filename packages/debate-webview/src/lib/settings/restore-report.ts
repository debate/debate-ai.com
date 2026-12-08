/**
 * @fileoverview Reading and describing the answer of `POST
 * /api/settings/saved-data` (Restore), for Settings → Privacy → Download
 * your data → **Restore from a download…**.
 *
 * The route reads back a file made by **Download everything** or **Download
 * settings only** (or an older single-item export) and only ever adds: items,
 * tool data and "More saved work" rows still in the account are skipped, and
 * account settings are filled in only where the account has no value. It
 * answers `{ restored, restoredToolRecords, restoredMoreSavedWork,
 * restoredSettings, skipped }` (`RestoreReport` in
 * `apps/debate-web/lib/saved-data/saved-data-restore.ts`).
 *
 * {@link normalizeRestoreReport} keeps only well-formed fields of that body,
 * so a partial or odd answer reads as "nothing restored" instead of throwing,
 * and {@link describeRestored} turns it into one sentence.
 *
 * @module lib/settings/restore-report
 */

/** The work kinds Restore writes back as whole items (`ITEM_KINDS` on the server). */
export const RESTORE_ITEM_KINDS = [
  "docs",
  "flows",
  "rounds",
  "practiceRounds",
  "wordCountRounds",
  "drills",
  "judgeDecisions",
  "speeches",
] as const

/** One of {@link RESTORE_ITEM_KINDS}. */
export type RestoreItemKind = (typeof RESTORE_ITEM_KINDS)[number]

/** Singular and plural noun per item kind. */
const ITEM_NOUNS: Record<RestoreItemKind, readonly [string, string]> = {
  docs: ["document", "documents"],
  flows: ["flow", "flows"],
  rounds: ["round", "rounds"],
  practiceRounds: ["practice debate", "practice debates"],
  wordCountRounds: ["word-count round", "word-count rounds"],
  drills: ["drill set", "drill sets"],
  judgeDecisions: ["judge decision", "judge decisions"],
  speeches: ["sent speech", "sent speeches"],
}

/**
 * Nouns for the "More saved work" tables Restore writes back
 * (`RESTORABLE_SQL_TOOLS` on the server, plus `coachMaterialVersions`). Any
 * other key reads as "saved work item", so a table the server learns to
 * restore later still shows up in the count.
 */
export const MORE_SAVED_WORK_NOUNS: Readonly<Record<string, readonly [string, string]>> = {
  roundPairings: ["briefing", "briefings"],
  strategyRecommendations: ["strategy", "strategies"],
  counselPanelAssessments: ["outcome chart", "outcome charts"],
  sprintSessions: ["topic sprint", "topic sprints"],
  quickCards: ["quick card", "quick cards"],
  learnDecks: ["flashcard deck", "flashcard decks"],
  learnCards: ["flashcard", "flashcards"],
  dailyBestCardComments: ["best-card comment", "best-card comments"],
  customOpponentPersonas: ["opponent persona", "opponent personas"],
  coachMaterials: ["coach material", "coach materials"],
  coachMaterialVersions: ["earlier coach material version", "earlier coach material versions"],
  tournamentResults: ["tournament result", "tournament results"],
}

const FALLBACK_NOUNS = ["saved work item", "saved work items"] as const

/** One item, tool or setting Restore left alone, and why. */
export interface RestoreSkip {
  kind: string
  title: string
  reason: string
}

/** The well-formed parts of Restore's answer. */
export interface RestoreReport {
  /** Items written, per kind; only kinds with at least one. */
  restored: Partial<Record<RestoreItemKind, number>>
  /** Tool-data records written, across every tool. */
  restoredToolRecords: number
  /** "More saved work" rows written, per table key; only keys with at least one. */
  restoredMoreSavedWork: Record<string, number>
  /** Labels of the account settings filled in ("Color theme", "Editor settings"…). */
  restoredSettings: string[]
  /** What was left alone, with why. */
  skipped: RestoreSkip[]
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

const isCount = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value > 0

/** Whole positive counts out of a `{ key: n }` object; anything else is dropped. */
function countsOf(value: unknown): Record<string, number> {
  if (!isRecord(value)) return {}
  const out: Record<string, number> = {}
  for (const [key, n] of Object.entries(value)) if (isCount(n)) out[key] = n
  return out
}

/**
 * The parts of a Restore answer this UI can show, or `null` when `body` isn't
 * one (no `restored` object), so the caller can show an error instead.
 */
export function normalizeRestoreReport(body: unknown): RestoreReport | null {
  if (!isRecord(body) || !isRecord(body.restored)) return null
  const restoredCounts = countsOf(body.restored)
  const restored: Partial<Record<RestoreItemKind, number>> = {}
  for (const kind of RESTORE_ITEM_KINDS) if (restoredCounts[kind]) restored[kind] = restoredCounts[kind]
  const restoredSettings = Array.isArray(body.restoredSettings)
    ? body.restoredSettings.filter((label): label is string => typeof label === "string" && label.trim() !== "")
    : []
  const skipped = Array.isArray(body.skipped)
    ? body.skipped.filter(isRecord).map((skip) => ({
        kind: typeof skip.kind === "string" ? skip.kind : "",
        title: typeof skip.title === "string" && skip.title.trim() ? skip.title : "Untitled",
        reason: typeof skip.reason === "string" ? skip.reason : "",
      }))
    : []
  return {
    restored,
    restoredToolRecords: isCount(body.restoredToolRecords) ? body.restoredToolRecords : 0,
    restoredMoreSavedWork: countsOf(body.restoredMoreSavedWork),
    restoredSettings,
    skipped,
  }
}

/** Whether Restore wrote anything at all. */
export function restoredAnything(report: RestoreReport): boolean {
  return (
    report.restoredToolRecords > 0 ||
    report.restoredSettings.length > 0 ||
    Object.values(report.restoredMoreSavedWork).some((n) => n > 0) ||
    Object.values(report.restored).some((n) => (n ?? 0) > 0)
  )
}

const counted = (n: number, [one, many]: readonly [string, string]) => `${n} ${n === 1 ? one : many}`

/**
 * One sentence for a Restore answer: "Restored 2 flows, 1 document, 3 quick
 * cards, 5 tool data records and 4 settings." — or "Nothing new to restore."
 * Items come first in {@link RESTORE_ITEM_KINDS} order, then "More saved
 * work" tables in the order the server listed them, then tool data, then
 * settings.
 */
export function describeRestored(report: RestoreReport): string {
  const parts: string[] = []
  for (const kind of RESTORE_ITEM_KINDS) {
    const n = report.restored[kind] ?? 0
    if (n > 0) parts.push(counted(n, ITEM_NOUNS[kind]))
  }
  for (const [key, n] of Object.entries(report.restoredMoreSavedWork)) {
    if (n > 0) parts.push(counted(n, MORE_SAVED_WORK_NOUNS[key] ?? FALLBACK_NOUNS))
  }
  if (report.restoredToolRecords > 0) parts.push(counted(report.restoredToolRecords, ["tool data record", "tool data records"]))
  if (report.restoredSettings.length > 0) parts.push(counted(report.restoredSettings.length, ["setting", "settings"]))
  if (parts.length === 0) return "Nothing new to restore."
  const list = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`
  return `Restored ${list}.`
}

/**
 * Where restored work shows up, one line per place that only picks it up on
 * its next load. Empty when nothing restored needs a note.
 */
export function restoreFollowUpNotes(report: RestoreReport): string[] {
  const more = report.restoredMoreSavedWork
  const notes: string[] = []
  if (report.restoredSettings.length > 0) {
    notes.push(
      `Restored settings: ${report.restoredSettings.join(", ")}. Settings already in your account were kept. They apply the next time each page loads.`,
    )
  }
  if (report.restoredToolRecords > 0) {
    notes.push("Restored tool data is syncing to this device now. On your other devices it shows up the next time they sync.")
  }
  if ((more.quickCards ?? 0) + (more.learnDecks ?? 0) + (more.learnCards ?? 0) > 0) {
    notes.push("Restored quick cards and flashcards show up in the Reason Editor the next time it opens on each device.")
  }
  if ((more.coachMaterials ?? 0) + (more.coachMaterialVersions ?? 0) > 0) {
    notes.push("Restored coach materials and their earlier versions show up in Coach Materials the next time it opens on each device.")
  }
  if ((more.tournamentResults ?? 0) > 0) {
    notes.push("Restored tournament results show up in Tournament Results the next time it opens on each device.")
  }
  if ((more.customOpponentPersonas ?? 0) > 0) {
    notes.push("Restored opponent personas come back private. To share one with your team again, share it from the persona library.")
  }
  return notes
}
