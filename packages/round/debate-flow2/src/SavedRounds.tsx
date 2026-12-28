"use client"

/**
 * @fileoverview flow2's Saved rounds panel: the rounds the judge kept, each
 * with Open and Delete.
 *
 * @module debate-flow2/SavedRounds
 */

import { useEffect, useRef } from "react"
import type { SavedRound } from "./lib/saved-rounds"
import { sideName } from "./lib/speeches"

interface SavedRoundsPanelProps {
  rounds: readonly SavedRound[]
  /** The saved copy of the round on screen, if any. */
  openId?: string
  /** The round a `/flow2?saved=` link asked for, outlined. */
  linkedId: string | null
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
export function SavedRoundsPanel({ rounds, openId, linkedId, onOpen, onDelete }: SavedRoundsPanelProps) {
  const linkedRow = useRef<HTMLLIElement | null>(null)
  const linkedFound = linkedId !== null && rounds.some((r) => r.id === linkedId)

  useEffect(() => {
    if (linkedFound) linkedRow.current?.scrollIntoView?.({ block: "center" })
  }, [linkedFound])

  return (
    <section id="f2-saved" className="f2-card no-print" aria-labelledby="f2-saved-title">
      <h2 id="f2-saved-title">Saved rounds</h2>
      <p className="f2-small">
        Kept on this device, and in your Debate AI account when you're signed in, so you can open them anywhere.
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
            const details = [
              saved.round.vote ? `Voted ${sideName(saved.round.vote)}` : "No vote yet",
              savedOn(saved.updatedAt),
              saved.id === openId ? "open now" : "",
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
