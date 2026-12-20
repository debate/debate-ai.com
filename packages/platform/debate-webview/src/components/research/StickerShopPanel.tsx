"use client"

/**
 * @fileoverview Sticker shop — buy a printed laptop sticker with your debater
 * level logo, name, judge, and tournament. Unlocked when the debater has won
 * a practice round or received at least one judge award.
 */

import { useEffect, useState } from "react"
import { Award, CreditCard, Trophy, X } from "lucide-react"
import { Button } from "@debate-ai/research-evidence/src/ui/primitives/button"
import { Input } from "@debate-ai/research-evidence/src/ui/primitives/input"
import { Label } from "@debate-ai/research-evidence/src/ui/primitives/label"
import { PanelShell } from "@debate-ai/research-evidence/src/ui/panels/panel-shell"
import { DebaterLevelState, computeLevelProgress, rankTitleForLevel } from "@debate-ai/community"
import { JUDGE_AWARDS_BY_KIND } from "@debate-ai/community"
import { listJudgeAwardsForDebater } from "@debate-ai/community"
import {
  DEBATER_LEVEL_STORAGE_KEY,
  loadDebaterLevelState,
} from "@debate-ai/community"
import { TiltBadge } from "./TiltBadge"

/** Rank -> debater-level imgur logo mapping. */
const LEVEL_LOGOS: Record<string, string> = {
  Novice: "https://i.imgur.com/S9QAmli.png",
  "JV Debater": "https://i.imgur.com/e2dmeOA.png",
  "Varsity Debater": "https://i.imgur.com/eJ9jtza.png",
  Octofinalist: "https://i.imgur.com/grVj3kk.png",
  Quarterfinalist: "https://i.imgur.com/BgMCyP5.png",
  Semifinalist: "https://i.imgur.com/mRbAE4b.png",
  Finalist: "https://i.imgur.com/TkYzW2l.png",
  "Tournament Champion": "https://i.imgur.com/VbNI6bB.png",
  "TOC Legend": "https://i.imgur.com/d3YazEe.png",
}

function isEligible(practiceWinCount: number, awardCount: number) {
  return practiceWinCount > 0 || awardCount > 0
}

export function StickerShopPanel() {
  const [state, setState] = useState<DebaterLevelState | null>(null)
  const [practiceWinCount, setPracticeWinCount] = useState(0)
  const [awardCount, setAwardCount] = useState(0)
  const [debaterName, setDebaterName] = useState("")
  const [judgeName, setJudgeName] = useState("")
  const [tournament, setTournament] = useState("")
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setState(loadDebaterLevelState())
    if (state) {
      setPracticeWinCount(state.lifetimeCounts.practice_win ?? 0)
      const awards = listJudgeAwardsForDebater(state.id ?? "")
      setAwardCount(awards.length)
    }
  }, [])

  const progress = useMemo(() => {
    if (!state) return null
    return computeLevelProgress(state.totalXp)
  }, [state])

  const title = progress?.title ?? "Novice"
  const logoUrl = LEVEL_LOGOS[title] ?? LEVEL_LOGOS.Novice
  const eligible = isEligible(practiceWinCount, awardCount)

  return (
    <PanelShell
      title="Sticker Shop"
      description="Buy a printed laptop sticker with your debater level logo, name, judge, and tournament."
    >
      <div className="mb-6 rounded-lg border border-border bg-muted/50 p-4">
        <div className="flex items-start gap-3 text-sm">
          <X className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" />
          <div>
            <div className="font-medium text-foreground">
              Stickers are earned, not sold yet.
            </div>
            <p className="mt-1 text-muted-foreground text-sm">
              You can buy a sticker once you{" "}
              <span className="font-medium">
                won a practice round
              </span>{" "}
              <span className="text-muted-foreground text-xs">
                ({practiceWinCount} so far)
              </span>{" "}
              or received{" "}
              <span className="font-medium">a judge award</span>{" "}
              <span className="text-muted-foreground text-xs">
                ({awardCount} so far)
              </span>.
            </p>
          </div>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-1 lg:grid-cols-2">
        {/* Sticker preview */}
        <div className="flex flex-col items-center gap-4 rounded-xl border border-border bg-card p-6">
          <div className="relative w-48 h-32 rounded-lg border border-border overflow-hidden shadow-sm">
            <img
              src={logoUrl}
              alt={`Debater level logo: ${title}`}
              className="w-full h-full object-cover"
            />
          </div>
          <div className="flex flex-col items-center gap-1 text-center">
            <div className="text-lg font-bold tracking-tight">
              {debaterName || "Your Name"}
            </div>
            <div className="text-sm text-muted-foreground">
              {judgeName ? `Judge: ${judgeName}` : "Judge name"}
            </div>
            <div className="text-sm text-muted-foreground">
              {tournament ? `Tournament: ${tournament}` : "Tournament name"}
            </div>
            <div className="text-xs font-medium text-primary">{title}</div>
          </div>
          <div className="text-xs text-muted-foreground">
            Sticker preview: level logo + your name + judge + tournament.
          </div>
        </div>

        {/* Sticker builder form */}
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <Label htmlFor="sticker-debater-name" className="text-xs font-medium text-foreground">
                Your name
              </Label>
              <Input
                id="sticker-debater-name"
                value={debaterName}
                onChange={(e) => setDebaterName(e.target.value)}
                placeholder="Debater name"
                className="h-9 text-sm"
              />
            </div>
            <div>
              <Label htmlFor="sticker-judge-name" className="text-xs font-medium text-foreground">
                Judge name
              </Label>
              <Input
                id="sticker-judge-name"
                value={judgeName}
                onChange={(e) => setJudgeName(e.target.value)}
                placeholder="Judge"
                className="h-9 text-sm"
              />
            </div>
            <div>
              <Label htmlFor="sticker-tournament" className="text-xs font-medium text-foreground">
                Tournament
              </Label>
              <Input
                id="sticker-tournament"
                value={tournament}
                onChange={(e) => setTournament(e.target.value)}
                placeholder="Tournament"
                className="h-9 text-sm"
              />
            </div>
            <div className="flex items-end gap-1">
              <span className="text-xs font-medium text-foreground">Sticker</span>
              <span className="text-xs font-semibold text-foreground">$12</span>
            </div>
          </div>
          <div className="mt-4 rounded-lg border border-border p-4">
            <div className="mb-2 text-xs font-medium text-foreground">Eligibility</div>
            <ul className="flex flex-col gap-1 text-sm text-muted-foreground">
              <li className="flex items-center gap-2">
                <Trophy className="h-4 w-4" aria-hidden="true" />
                <span>
                  Won a round{" "}
                  {(practiceWinCount > 0 ? "(earned)" : "(not yet)"}
                </span>
              </li>
              <li className="flex items-center gap-2">
                <Award className="h-4 w-4" aria-hidden="true" />
                <span>
                  Judge award{(awardCount > 0 ? `(earned ×${awardCount})` : "(not yet)"}
                </span>
              </li>
            </ul>
          </div>
          <Button
            size="lg"
            disabled={!eligible || !debaterName.trim()}
            onClick={() => {
              if (!eligible) {
                setError("Win a round or earn a judge award before buying.")
                return
              }
              if (!debaterName.trim()) {
                setError("Enter your name for the sticker.")
                return
              }
              setError(null)
              alert(
                `Order placed: ${debaterName} — ${title} level logo sticker with "${judgeName}" and "${tournament}" printed beneath.`
              )
            }}
            className={eligible && debaterName.trim() ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}
          >
            Buy Printed Sticker
          </Button>
          {error && (
            <p className="mt-2 text-xs text-destructive">{error}</p>
          )}
          <div className="mt-3 text-xs text-muted-foreground">
            <CreditCard className="h-3.5 w-3.5 mr-1.5" aria-hidden="true" />
            Stickers print within 5–7 business days. One sticker per round win or judge award.
          </div>
        </div>
      </div>
    </PanelShell>
  )
}
