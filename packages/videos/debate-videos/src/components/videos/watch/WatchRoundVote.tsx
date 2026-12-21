"use client"

/**
 * @fileoverview Community voting inside the watch page's judging panel.
 * Anyone can see the Aff/Neg tally; casting a ballot needs a signed-in
 * account. The signed-in viewer sees their own vote and reason; nobody
 * else's reason or name is shown.
 *
 * @module components/videos/watch/WatchRoundVote
 */

import { useEffect, useState, type FormEvent } from "react"
import { Loader2 } from "lucide-react"
import { cn } from "../../../ui/lib/utils"
import { Button } from "../../../ui/primitives/button"
import { Textarea } from "../../../ui/primitives/textarea"
import {
  MAX_VOTE_REASON_LENGTH,
  ROUND_VIDEO_VOTE_PATH,
  parseRoundVideoVoteState,
  type RoundVideoVoteState,
  type RoundVoteSide,
} from "../../../lib/round-video-vote"
import { SIDE_TEXT } from "./JudgeVotes"

interface WatchRoundVoteProps {
  videoId: string
  affTeam?: string | null
  negTeam?: string | null
  className?: string
}

function sideName(side: RoundVoteSide, team?: string | null): string {
  const label = side === "aff" ? "Aff" : "Neg"
  return team ? `${team} (${label})` : label
}

export function WatchRoundVote({ videoId, affTeam, negTeam, className }: WatchRoundVoteProps) {
  const [state, setState] = useState<RoundVideoVoteState | null>(null)
  const [side, setSide] = useState<RoundVoteSide | "">("")
  const [reason, setReason] = useState("")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setState(null)
    setError(null)
    fetch(`${ROUND_VIDEO_VOTE_PATH}?id=${encodeURIComponent(videoId)}`)
      .then(async (res) => {
        if (!res.ok) throw new Error("Could not load votes.")
        return parseRoundVideoVoteState(await res.json())
      })
      .then((next) => {
        if (cancelled) return
        setState(next)
        if (next.myVote) {
          setSide(next.myVote.side)
          setReason(next.myVote.reason)
        } else {
          setSide("")
          setReason("")
        }
      })
      .catch(() => {
        if (!cancelled) setError("Could not load votes.")
      })
    return () => {
      cancelled = true
    }
  }, [videoId])

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!state?.signedIn || !side || saving) return
    setSaving(true)
    setError(null)
    try {
      const res = await fetch(ROUND_VIDEO_VOTE_PATH, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: videoId, side, reason }),
      })
      const body = await res.json().catch(() => null)
      if (!res.ok) {
        throw new Error(typeof body?.error === "string" ? body.error : "Could not save your vote.")
      }
      const next = parseRoundVideoVoteState(body)
      setState(next)
      if (next.myVote) {
        setSide(next.myVote.side)
        setReason(next.myVote.reason)
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save your vote.")
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className={cn("flex flex-col gap-1.5 text-xs", className)} data-testid="watch-round-vote">
      <span className="font-medium text-foreground">Your vote</span>
      {state === null && !error ? (
        <span className="flex items-center gap-1.5 text-muted-foreground" role="status">
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          Loading votes…
        </span>
      ) : (
        <span className="text-muted-foreground" data-testid="watch-round-vote-tally">
          <span className={SIDE_TEXT.aff}>{state?.aff ?? 0} Aff</span>
          {" · "}
          <span className={SIDE_TEXT.neg}>{state?.neg ?? 0} Neg</span>
        </span>
      )}

      {state && !state.signedIn ? (
        <p className="text-muted-foreground">
          <a href="/login" className="font-medium text-primary underline-offset-2 hover:underline">
            Sign in
          </a>{" "}
          to vote and write a reason.
        </p>
      ) : null}

      {state?.signedIn ? (
        <form className="flex flex-col gap-1.5" onSubmit={submit}>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Vote Aff or Neg">
            {(["aff", "neg"] as const).map((choice) => (
              <Button
                key={choice}
                type="button"
                size="sm"
                variant={side === choice ? "default" : "outline"}
                className={cn("h-7 px-2 text-xs", side === choice && SIDE_TEXT[choice])}
                aria-pressed={side === choice}
                onClick={() => setSide(choice)}
              >
                {sideName(choice, choice === "aff" ? affTeam : negTeam)}
              </Button>
            ))}
          </div>
          <label className="flex flex-col gap-1">
            <span className="text-muted-foreground">Reason</span>
            <Textarea
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              maxLength={MAX_VOTE_REASON_LENGTH}
              rows={2}
              required
              aria-label="Reason for your vote"
              placeholder="Why this side won"
              className="min-h-12 text-xs"
            />
          </label>
          <Button type="submit" size="sm" className="h-7 w-fit px-2 text-xs" disabled={!side || !reason.trim() || saving}>
            {saving ? "Saving…" : state.myVote ? "Update vote" : "Cast vote"}
          </Button>
          {state.myVote ? (
            <p className="text-muted-foreground" data-testid="watch-round-vote-mine">
              You voted {sideName(state.myVote.side, state.myVote.side === "aff" ? affTeam : negTeam)}.
            </p>
          ) : null}
        </form>
      ) : null}

      {error ? (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  )
}
