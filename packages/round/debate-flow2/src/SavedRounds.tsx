"use client"

/**
 * @fileoverview flow2's Saved rounds panel: the rounds the judge kept, each
 * with Open, Delete and, when the host page knows, whether it is in the
 * judge's account.
 *
 * @module debate-flow2/SavedRounds
 */

import { useEffect, useRef, useState } from "react"
import type { SavedRound } from "./lib/saved-rounds"
import { sideName } from "./lib/speeches"

/** Where a saved round stands with the judge's account. */
export type SavedRoundAccountStatus = "saved" | "unsent" | "too-large"

/** Reads each saved round's status by id; a round whose status isn't known is left out. */
export type ReadAccountStatuses = () => ReadonlyMap<string, SavedRoundAccountStatus>

/** How often the open panel re-reads the statuses: the account sync has no "sent" event. */
export const ACCOUNT_STATUS_POLL_MS = 2_000

const ACCOUNT_STATUS_TEXT: Record<SavedRoundAccountStatus, string> = {
  saved: "✓ in your account",
  unsent: "not in your account yet",
  "too-large": "too big for your account, so only on this device",
}

const NO_STATUSES: ReturnType<ReadAccountStatuses> = new Map()

function useAccountStatuses(read: ReadAccountStatuses | undefined, rounds: readonly SavedRound[]) {
  const [statuses, setStatuses] = useState(NO_STATUSES)
  useEffect(() => {
    if (!read) return
    const refresh = () => {
      const next = read()
      setStatuses((prev) =>
        prev.size === next.size && [...next].every(([id, status]) => prev.get(id) === status) ? prev : next,
      )
    }
    refresh()
    const timer = setInterval(refresh, ACCOUNT_STATUS_POLL_MS)
    return () => clearInterval(timer)
  }, [read, rounds])
  return statuses
}

interface SavedRoundsPanelProps {
  rounds: readonly SavedRound[]
  /** The saved copy of the round on screen, if any. */
  openId?: string
  /** The round a `/flow2?saved=` link asked for, outlined. */
  linkedId: string | null
  readAccountStatuses?: ReadAccountStatuses
  onOpen: (saved: SavedRound) => void
  onDelete: (saved: SavedRound) => void
}

function savedOn(updatedAt: number): string {
  const date = new Date(updatedAt)
  return updatedAt > 0 && !Number.isNaN(date.getTime())
    ? date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })
    : ""
}

/** The list under the header. */
export function SavedRoundsPanel({
  rounds,
  openId,
  linkedId,
  readAccountStatuses,
  onOpen,
  onDelete,
}: SavedRoundsPanelProps) {
  const accountStatuses = useAccountStatuses(readAccountStatuses, rounds)
  const linkedRow = useRef<HTMLLIElement | null>(null)
  const linkedFound = linkedId !== null && rounds.some((r) => r.id === linkedId)

  useEffect(() => {
    if (linkedFound) linkedRow.current?.scrollIntoView?.({ block: "center" })
  }, [linkedFound])

  return (
    <section id="f2-saved" className="f2-card no-print" aria-labelledby="f2-saved-title">
      <h2 id="f2-saved-title">Saved rounds</h2>
      <p className="f2-small">
        Kept on this device, and in your Debate AI account when you're signed in, so you can open them anywhere. Once
        a round is saved, your later edits to it save by themselves.
      </p>
      {linkedId !== null && !linkedFound ? (
        <p className="f2-small" role="status">
          The round you followed a link to isn't on this device. If you're signed in to the account that saved it, it
          shows here once your account loads, unless it was deleted.
        </p>
      ) : null}
      {rounds.length === 0 ? (
        <p>No saved rounds yet. Press Save round to keep the one you're writing.</p>
      ) : (
        <ul className="f2-saved-list">
          {rounds.map((saved) => {
            const accountStatus = accountStatuses.get(saved.id)
            const details = [
              saved.round.vote ? `Voted ${sideName(saved.round.vote)}` : "No vote yet",
              savedOn(saved.updatedAt),
              saved.id === openId ? "open now" : "",
              accountStatus ? ACCOUNT_STATUS_TEXT[accountStatus] : "",
            ].filter(Boolean)
            return (
              <li
                key={saved.id}
                ref={saved.id === linkedId ? linkedRow : undefined}
                className={`f2-saved-row${saved.id === linkedId ? " is-linked" : ""}`}
              >
                <div className="f2-saved-text">
                  <strong>{saved.title}</strong>
                  <span className="f2-small">{details.join(" · ")}</span>
                </div>
                <button type="button" className="f2-btn" aria-label={`Open ${saved.title}`} onClick={() => onOpen(saved)}>
                  Open
                </button>
                <button type="button" className="f2-btn" aria-label={`Delete ${saved.title}`} onClick={() => onDelete(saved)}>
                  Delete
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
