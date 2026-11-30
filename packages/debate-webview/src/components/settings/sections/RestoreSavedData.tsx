"use client"

/**
 * @fileoverview "Restore from export…" under Settings → General → Saved to
 * your account. Picks a JSON file made by **Export** or **Export all as
 * JSON**, posts it to `POST /api/settings/saved-data`, and reports what came
 * back (documents, flows, rounds, practice debates vs AI, word-count rounds,
 * drill sets, judge decisions, sent speeches, tool data, and the quick cards,
 * flashcard decks, flashcards and opponent personas of "More saved work",
 * personas always private, and the account settings the account had no
 * value for) and what was skipped (items and settings still in the account,
 * invalid ones, More saved work Restore can't bring back yet).
 * The server only ever adds rows and never replaces a setting.
 *
 * @module components/settings/sections/RestoreSavedData
 */

import { useRef, useState } from "react"
import { getToolSyncSnapshot } from "../../../lib/tools/tool-sync-store"

type Kind = "docs" | "flows" | "rounds" | "practiceRounds" | "wordCountRounds" | "drills" | "judgeDecisions" | "speeches"

interface RestoreReport {
  restored: Partial<Record<Kind, number>>
  /** Tool-data records written (opponent profiles, pinned debates, shortcuts…), across every tool. */
  restoredToolRecords?: number
  /** "More saved work" rows written, per table key (`quickCards`, `learnDecks`, `learnCards`). */
  restoredMoreSavedWork?: Record<string, number>
  /** Labels of the account settings filled in ("Color theme", "Editor settings"…). */
  restoredSettings?: string[]
  skipped: Array<{ kind: Kind | "toolRecords" | "moreSavedWork" | "settings"; title: string; reason: string }>
}

type RestoreState =
  | { status: "idle" }
  | { status: "restoring" }
  | { status: "error"; message: string }
  | { status: "done"; report: RestoreReport }

const NOUNS: Record<Kind, [string, string]> = {
  docs: ["document", "documents"],
  flows: ["flow", "flows"],
  rounds: ["round", "rounds"],
  practiceRounds: ["practice debate", "practice debates"],
  wordCountRounds: ["word-count round", "word-count rounds"],
  drills: ["drill set", "drill sets"],
  judgeDecisions: ["judge decision", "judge decisions"],
  speeches: ["sent speech", "sent speeches"],
}

/** Nouns for the "More saved work" tables Restore writes back; any other key reads as "saved work item". */
const MORE_SAVED_WORK_NOUNS: Record<string, [string, string]> = {
  quickCards: ["quick card", "quick cards"],
  learnDecks: ["flashcard deck", "flashcard decks"],
  learnCards: ["flashcard", "flashcards"],
  customOpponentPersonas: ["opponent persona", "opponent personas"],
  coachMaterials: ["coach material", "coach materials"],
  coachMaterialVersions: ["earlier coach material version", "earlier coach material versions"],
  tournamentResults: ["tournament result", "tournament results"],
}

/** Tables whose restored rows show up in the Reason Editor. */
const REASON_EDITOR_KEYS = ["quickCards", "learnDecks", "learnCards"]

/** "Restored 2 flows, 1 document, 3 quick cards, 5 tool data records and 4 settings." — or the nothing-restored line. */
export function describeRestored(
  restored: RestoreReport["restored"],
  restoredToolRecords = 0,
  restoredMoreSavedWork: Record<string, number> = {},
  restoredSettings = 0,
): string {
  const parts = (Object.keys(NOUNS) as Kind[])
    .filter((kind) => (restored[kind] ?? 0) > 0)
    .map((kind) => {
      const n = restored[kind] ?? 0
      return `${n} ${NOUNS[kind][n === 1 ? 0 : 1]}`
    })
  for (const [key, n] of Object.entries(restoredMoreSavedWork)) {
    if (!(n > 0)) continue
    const nouns = MORE_SAVED_WORK_NOUNS[key] ?? ["saved work item", "saved work items"]
    parts.push(`${n} ${nouns[n === 1 ? 0 : 1]}`)
  }
  if (restoredToolRecords > 0) parts.push(`${restoredToolRecords} tool data ${restoredToolRecords === 1 ? "record" : "records"}`)
  if (restoredSettings > 0) parts.push(`${restoredSettings} ${restoredSettings === 1 ? "setting" : "settings"}`)
  if (parts.length === 0) return "Nothing new to restore."
  const list = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`
  return `Restored ${list}.`
}

/** The route's per-table counts, keeping only whole positive numbers; anything else reads as nothing restored. */
function countsOf(value: unknown): Record<string, number> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {}
  const out: Record<string, number> = {}
  for (const [key, n] of Object.entries(value)) if (typeof n === "number" && Number.isInteger(n) && n > 0) out[key] = n
  return out
}

/** The route's restored setting labels, keeping only non-empty strings. */
function labelsOf(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((label): label is string => typeof label === "string" && label.trim() !== "") : []
}

export function RestoreSavedData({ onRestored }: { onRestored: () => void }) {
  const input = useRef<HTMLInputElement>(null)
  const [state, setState] = useState<RestoreState>({ status: "idle" })

  async function restore(file: File) {
    setState({ status: "restoring" })
    try {
      const res = await fetch("/api/settings/saved-data", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: await file.text(),
      })
      const body = (await res.json().catch(() => null)) as (RestoreReport & { error?: string }) | null
      if (!res.ok || !body || !body.restored) {
        setState({ status: "error", message: body?.error ?? "Couldn't restore this file. Try again later." })
        return
      }
      const restoredToolRecords = typeof body.restoredToolRecords === "number" ? body.restoredToolRecords : 0
      const restoredMoreSavedWork = countsOf(body.restoredMoreSavedWork)
      const restoredSettings = labelsOf(body.restoredSettings)
      setState({
        status: "done",
        report: { restored: body.restored, restoredToolRecords, restoredMoreSavedWork, restoredSettings, skipped: body.skipped ?? [] },
      })
      if (
        restoredToolRecords > 0 ||
        restoredSettings.length > 0 ||
        Object.values(restoredMoreSavedWork).some((n) => n > 0) ||
        Object.values(body.restored).some((n) => (n ?? 0) > 0)
      )
        onRestored()
      // The tool-record merge adopts records only the account holds, so run
      // it now rather than waiting for the next page load or the 10-minute TTL.
      if (restoredToolRecords > 0) getToolSyncSnapshot().resync()
    } catch {
      setState({ status: "error", message: "Couldn't restore this file. Try again later." })
    }
  }

  return (
    <div className="mt-2 text-xs">
      <input
        ref={input}
        type="file"
        accept="application/json,.json"
        className="sr-only"
        aria-label="Export file to restore"
        tabIndex={-1}
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ""
          if (file) void restore(file)
        }}
      />
      <button type="button" className="underline" disabled={state.status === "restoring"} onClick={() => input.current?.click()}>
        {state.status === "restoring" ? "Restoring…" : "Restore from export…"}
      </button>
      {state.status === "error" && (
        <p role="alert" className="mt-1 text-destructive">
          {state.message}
        </p>
      )}
      {state.status === "done" && (
        <div role="status" className="mt-1 text-muted-foreground">
          <p>
            {describeRestored(
              state.report.restored,
              state.report.restoredToolRecords,
              state.report.restoredMoreSavedWork,
              state.report.restoredSettings?.length ?? 0,
            )}
          </p>
          {(state.report.restoredSettings?.length ?? 0) > 0 && (
            <p>
              Restored settings: {state.report.restoredSettings?.join(", ")}. Settings already in your account were kept. They apply the next time
              each page loads.
            </p>
          )}
          {(state.report.restoredToolRecords ?? 0) > 0 && (
            <p>Restored tool data is syncing to this device now. On your other devices it shows up the next time they sync.</p>
          )}
          {REASON_EDITOR_KEYS.some((key) => (state.report.restoredMoreSavedWork?.[key] ?? 0) > 0) && (
            <p>Restored quick cards and flashcards show up in the Reason Editor the next time it opens on each device.</p>
          )}
          {((state.report.restoredMoreSavedWork?.coachMaterials ?? 0) > 0 || (state.report.restoredMoreSavedWork?.coachMaterialVersions ?? 0) > 0) && (
            <p>Restored coach materials and their earlier versions show up in Coaching → Materials the next time it opens on each device.</p>
          )}
          {(state.report.restoredMoreSavedWork?.tournamentResults ?? 0) > 0 && (
            <p>Restored tournament results show up in Coaching → Tournament results the next time it opens on each device.</p>
          )}
          {(state.report.restoredMoreSavedWork?.customOpponentPersonas ?? 0) > 0 && (
            <p>Restored opponent personas come back private. To share one with your team again, share it from the persona library.</p>
          )}
          {state.report.skipped.length > 0 && (
            <details className="mt-1">
              <summary className="cursor-pointer">Skipped {state.report.skipped.length}</summary>
              <ul className="mt-1 space-y-0.5" aria-label="Skipped items">
                {state.report.skipped.map((skip, i) => (
                  <li key={i}>
                    <span className="text-foreground">{skip.title}</span> — {skip.reason}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
    </div>
  )
}
