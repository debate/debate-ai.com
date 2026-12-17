"use client"

/**
 * @fileoverview Settings → Privacy → Download your data → **Restore from a
 * download…**. Picks a JSON file made by **Download everything** or
 * **Download settings only** (or an older single-item export), posts it to
 * `POST /api/settings/saved-data`, and reports what came back and what was
 * skipped. The server only ever adds: items still in the account are skipped
 * and a setting the account already has is never replaced, so restoring the
 * same file twice is harmless.
 *
 * Shown only when signed in; the route answers 401 otherwise. When tool data
 * comes back it re-runs the tool-record merge (`getToolSyncSnapshot().resync`)
 * so this device picks it up without a reload.
 *
 * @module components/settings/sections/RestoreFromDownload
 */

import { useRef, useState } from "react"
import {
  describeRestored,
  normalizeRestoreReport,
  restoredAnything,
  restoreFollowUpNotes,
  type RestoreReport,
} from "../../../lib/settings/restore-report"
import { getToolSyncSnapshot } from "../../../lib/tools/tool-sync-store"

/** The restore route; the same URL the downloads come from. */
export const RESTORE_ENDPOINT = "/api/settings/saved-data"

const GENERIC_ERROR = "Couldn't restore this file. Try again later."

type RestoreState =
  | { status: "idle" }
  | { status: "restoring"; fileName: string }
  | { status: "error"; message: string }
  | { status: "done"; fileName: string; report: RestoreReport }

const linkButtonStyle = {
  padding: 0,
  border: "none",
  background: "none",
  color: "inherit",
  font: "inherit",
  fontWeight: 600,
  textDecoration: "underline",
  cursor: "pointer",
} as const
const hintStyle = { display: "block", fontSize: 12, opacity: 0.6 } as const

/** Posts `file`'s text to Restore; resolves to the report or an error message. */
async function postRestore(file: File): Promise<{ report: RestoreReport } | { error: string }> {
  try {
    const res = await fetch(RESTORE_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: await file.text(),
    })
    const body = (await res.json().catch(() => null)) as unknown
    const report = res.ok ? normalizeRestoreReport(body) : null
    if (report) return { report }
    const message =
      body && typeof body === "object" && typeof (body as { error?: unknown }).error === "string"
        ? (body as { error: string }).error
        : GENERIC_ERROR
    return { error: message }
  } catch {
    return { error: GENERIC_ERROR }
  }
}

/**
 * The "Restore from a download…" control. `onRestored` runs after a restore
 * that wrote anything (not after "Nothing new to restore.").
 */
export function RestoreFromDownload({ onRestored }: { onRestored?: () => void } = {}) {
  const input = useRef<HTMLInputElement>(null)
  const [state, setState] = useState<RestoreState>({ status: "idle" })

  async function restore(file: File) {
    setState({ status: "restoring", fileName: file.name })
    const result = await postRestore(file)
    if ("error" in result) {
      setState({ status: "error", message: result.error })
      return
    }
    const { report } = result
    setState({ status: "done", fileName: file.name, report })
    if (restoredAnything(report)) onRestored?.()
    // The tool-record merge adopts records only the account holds, so run it
    // now rather than waiting for the next page load.
    if (report.restoredToolRecords > 0) getToolSyncSnapshot().resync()
  }

  const busy = state.status === "restoring"

  return (
    <div data-testid="privacy-restore" style={{ marginTop: 10, paddingTop: 10, borderTop: "1px solid rgba(127, 127, 127, 0.15)", fontSize: 13 }}>
      <input
        ref={input}
        type="file"
        accept="application/json,.json"
        aria-label="Downloaded file to restore"
        tabIndex={-1}
        style={{ position: "absolute", width: 1, height: 1, opacity: 0, pointerEvents: "none" }}
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ""
          if (file) void restore(file)
        }}
      />
      <button type="button" style={{ ...linkButtonStyle, opacity: busy ? 0.6 : 1 }} disabled={busy} onClick={() => input.current?.click()}>
        {busy ? "Restoring…" : "Restore from a download…"}
      </button>
      <span style={hintStyle}>
        Adds back anything in a downloaded file that isn&apos;t in your account. Nothing already saved is replaced, and settings you
        already have are kept.
      </span>
      {state.status === "error" && (
        <p role="alert" style={{ color: "#d33", margin: "6px 0 0" }}>
          {state.message}
        </p>
      )}
      {state.status === "done" && (
        <div role="status" style={{ margin: "6px 0 0" }}>
          <p style={{ margin: 0 }}>{describeRestored(state.report)}</p>
          {restoreFollowUpNotes(state.report).map((note) => (
            <p key={note} style={{ margin: "4px 0 0", fontSize: 12, opacity: 0.7 }}>
              {note}
            </p>
          ))}
          {state.report.skipped.length > 0 && (
            <details style={{ marginTop: 4, fontSize: 12 }}>
              <summary style={{ cursor: "pointer" }}>Skipped {state.report.skipped.length}</summary>
              <ul aria-label="Skipped items" style={{ margin: "4px 0 0", paddingLeft: 18 }}>
                {state.report.skipped.map((skip, i) => (
                  <li key={`${skip.kind}:${skip.title}:${i}`}>
                    <strong>{skip.title}</strong>
                    {skip.reason && <span style={{ opacity: 0.7 }}> — {skip.reason}</span>}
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
