"use client"

/**
 * @fileoverview Watch-page tournament badge: clicking the name offers a
 * search of that tournament and a control to view the whole bracket.
 * @module components/videos/watch/TournamentBracketControl
 */

import { useEffect, useState, type ReactNode } from "react"
import { Button } from "../../../ui/primitives/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "../../../ui/primitives/dialog"
import { linkableUrl } from "../../../lib/external-links"

interface BracketDebate {
  aff: string
  neg: string
  decision: string | null
  winnerSide: "aff" | "neg" | null
}

interface BracketRound {
  label: string
  debates: BracketDebate[]
}

interface BracketResponse {
  status: string
  message: string
  match: { tournamentName: string | null; url: string | null; source: string | null } | null
  bracket: { tournamentName: string; url: string; rounds: BracketRound[] } | null
}

interface TournamentBracketControlProps {
  videoId: string
  tournament: string
  searchName: string
  onSearch: (text: string) => void
  className?: string
  children: ReactNode
}

/** Tournament name button that opens search and the bracket viewer. */
export function TournamentBracketControl({
  videoId,
  tournament,
  searchName,
  onSearch,
  className,
  children,
}: TournamentBracketControlProps) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [bracketOpen, setBracketOpen] = useState(false)

  return (
    <>
      <button
        type="button"
        data-testid="tournament-name-button"
        onClick={() => setMenuOpen(true)}
        className={className}
      >
        {children}
      </button>
      <Dialog open={menuOpen} onOpenChange={setMenuOpen}>
        <DialogContent data-testid="tournament-bracket-menu">
          <DialogHeader>
            <DialogTitle>{tournament}</DialogTitle>
            <DialogDescription>Search this tournament in the library, or open its full bracket.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <Button
              variant="outline"
              onClick={() => {
                setMenuOpen(false)
                onSearch(searchName)
              }}
            >
              Search videos
            </Button>
            <Button
              data-testid="view-tournament-bracket"
              onClick={() => {
                setMenuOpen(false)
                setBracketOpen(true)
              }}
            >
              View tournament bracket
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      <TournamentBracketDialog videoId={videoId} tournament={tournament} open={bracketOpen} onOpenChange={setBracketOpen} />
    </>
  )
}

function TournamentBracketDialog({
  videoId,
  tournament,
  open,
  onOpenChange,
}: {
  videoId: string
  tournament: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const [state, setState] = useState<BracketResponse | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    let live = true
    setState(null)
    setError(null)
    fetch(`/api/videos/bracket?id=${encodeURIComponent(videoId)}`)
      .then(async (res) => {
        const data = (await res.json()) as BracketResponse & { error?: string }
        if (!res.ok) throw new Error(data.error || "Could not load the bracket")
        if (live) setState(data)
      })
      .catch((err: Error) => live && setError(err.message))
    return () => {
      live = false
    }
  }, [open, videoId])

  const rounds = state?.bracket?.rounds ?? []
  const title = state?.bracket?.tournamentName || state?.match?.tournamentName || tournament
  const sourceUrl = linkableUrl(state?.bracket?.url || state?.match?.url)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-3xl" data-testid="tournament-bracket-dialog">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>Elimination bracket from the tournament results.</DialogDescription>
        </DialogHeader>
        {!state && !error && <p className="text-muted-foreground text-sm">Loading bracket…</p>}
        {error && <p className="text-destructive text-sm">{error}</p>}
        {state && state.status !== "matched" && <p className="text-sm">{state.message}</p>}
        {state?.status === "matched" && rounds.length === 0 && (
          <p className="text-muted-foreground text-sm">This tournament has no elimination rounds posted yet.</p>
        )}
        {rounds.length > 0 && (
          <div className="flex gap-3 overflow-x-auto pb-2">
            {rounds.map((round) => (
              <section key={round.label} className="min-w-44 flex-1 rounded border p-2">
                <h3 className="mb-2 text-xs font-semibold tracking-wide uppercase">{round.label}</h3>
                <ul className="flex flex-col gap-2">
                  {round.debates.map((debate, index) => (
                    <li key={`${round.label}-${index}`} className="rounded border px-2 py-1 text-xs">
                      <div className={debate.winnerSide === "aff" ? "font-semibold" : ""}>{debate.aff}</div>
                      <div className={debate.winnerSide === "neg" ? "font-semibold" : ""}>{debate.neg}</div>
                      {debate.decision && <div className="text-muted-foreground mt-0.5">{debate.decision}</div>}
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
        {sourceUrl && (
          <a href={sourceUrl} target="_blank" rel="noreferrer" className="text-sm underline">
            Open results site
          </a>
        )}
      </DialogContent>
    </Dialog>
  )
}
