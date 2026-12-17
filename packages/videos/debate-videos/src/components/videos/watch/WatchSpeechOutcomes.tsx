/**
 * @fileoverview The "Alternatives" view (called "Outcomes" until 2026-11) inside a speech on the watch page: what
 * the speaker could have said instead, and how the ballot would likely have
 * gone after each alternative.
 *
 * Nothing runs until the reader asks — each run is an AI request — and the
 * last run per speech and judge panel is kept in this browser (see
 * `state/speechOutcomeCache.ts`), so stepping back to a speech shows it
 * again. Above the results the reader picks the **judge panel** — one to
 * five kinds of judge, each voting separately — and can steer what the
 * alternatives go for. The view has three parts:
 *
 *   - **Win-probability chart.** One row for the speech as given and one per
 *     alternative, each a single aff/neg split bar with the 50% line marked,
 *     so a ballot that flips is visible at a glance. The swing badge is
 *     measured for the side that gave the speech (see {@link speakerSwing}).
 *   - **Alternative cards.** Strategy tag, outline in speaking order, the
 *     trade-off and the predicted ballots — every judge's vote, RFD and the
 *     argument it turned on. The one that helps the speaker most is marked,
 *     and one whose ballot flips says so.
 *   - **Key clash** — what the decision turns on after this speech.
 *
 * Everything here is labelled as Claude's prediction. Ballots are not real
 * results, and the source it reasons from is a rough transcript.
 * @module components/watch/WatchSpeechOutcomes
 */

"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { AlertTriangle, Check, ChevronDown, Copy, RefreshCw, Scale, Sparkles, Trophy, Wand2 } from "lucide-react"
import { ScrollArea } from "../../../ui/primitives/scroll-area"
import { Tooltip, TooltipContent, TooltipTrigger } from "../../../ui/primitives/tooltip"
import type { RoundSpeech, SpeechSide } from "../../../lib/round-speeches"
import {
  DEFAULT_ALTERNATIVE_COUNT,
  DEFAULT_JUDGE_LENS,
  JUDGE_LENSES,
  MAX_ALTERNATIVES,
  MAX_PANEL,
  MIN_ALTERNATIVES,
  bestAlternativeIndex,
  judgeLabel,
  normalizePanel,
  panelKey,
  speakerSwing,
  speechOutcomesToMarkdown,
  swingSideLabel,
  type JudgeLens,
  type PredictedBallot,
  type RoundContext,
  type SpeechOutcomeSimulation,
} from "../../../lib/speech-outcomes"
import { requestSpeechOutcomes } from "../../../lib/speech-outcomes-client"
import {
  buildDeciderRedoInput,
  disagreesStrongly,
  llmAffProbability,
  rubricLevelLabel,
  type DeciderJudgeReading,
  type DeciderRedoJudgement,
} from "../../../lib/speech-decider"
import { requestDeciderRedoJudgement } from "../../../lib/speech-decider-client"
import { readCachedSpeechOutcome, writeCachedSpeechOutcome } from "../../../state/speechOutcomeCache"
import { shareVideoAiResult, sharedOutcome, useSharedVideoAi } from "../../../state/sharedVideoAi"
import { outcomeKey } from "../../../lib/shared-video-ai"
import { SPEECH_SIDE_STYLES } from "./speech-side-styles"
import { topRedoAlternatives } from "../../../lib/speech-redo"
import { SpeechRedoDialog } from "./SpeechRedoDialog"

/** Where the reader's judge panel is remembered. */
export const OUTCOME_PANEL_STORAGE_KEY = "debate-videos:outcome-panel"
/** The single judge chosen before panels existed; read once as the starting panel. */
export const OUTCOME_LENS_STORAGE_KEY = "debate-videos:outcome-lens"

function readPanel(): JudgeLens[] {
  try {
    const stored = window.localStorage.getItem(OUTCOME_PANEL_STORAGE_KEY)
    if (stored) {
      const parsed: unknown = JSON.parse(stored)
      if (Array.isArray(parsed)) return normalizePanel(parsed.filter((id): id is string => typeof id === "string"))
    }
    const legacy = window.localStorage.getItem(OUTCOME_LENS_STORAGE_KEY)
    return normalizePanel(legacy ? [legacy] : [DEFAULT_JUDGE_LENS])
  } catch {
    return [DEFAULT_JUDGE_LENS]
  }
}

interface WatchSpeechOutcomesProps {
  videoId: string
  videoTitle?: string
  speeches: RoundSpeech[]
  /** Index of the speech being re-imagined. */
  index: number
  /** What the video's metadata says about the round — format, teams, decision. */
  round?: RoundContext
  /** The whole round's captions, sent when the speech has nothing of its own. */
  roundTranscript?: string
  /** Tells the tab strip a run landed, so it can mark the speech. */
  onSimulated?: (speechKey: string) => void
}

type Status = { state: "idle" } | { state: "loading" } | { state: "error"; message: string }

export function WatchSpeechOutcomes({
  videoId,
  videoTitle,
  speeches,
  index,
  round,
  roundTranscript,
  onSimulated,
}: WatchSpeechOutcomesProps) {
  const speech = speeches[index]
  const [panel, setPanelState] = useState<JudgeLens[]>([DEFAULT_JUDGE_LENS])
  const [steer, setSteer] = useState("")
  const [count, setCount] = useState(DEFAULT_ALTERNATIVE_COUNT)
  const [simulation, setSimulation] = useState<SpeechOutcomeSimulation | null>(null)
  const [savedAt, setSavedAt] = useState<number | null>(null)
  const [status, setStatus] = useState<Status>({ state: "idle" })
  const [open, setOpen] = useState<number | null>(null)
  const [copied, setCopied] = useState(false)
  /** The alternative whose full speech is open, by index. */
  const [redo, setRedo] = useState<number | null>(null)
  /** Decider's read on the run; `null` until it is asked, or when it could not answer. */
  const [decider, setDecider] = useState<DeciderRedoJudgement | null>(null)
  const [deciderLoading, setDeciderLoading] = useState(false)
  /** The judge whose Decider numbers the bars, chips and pick follow; the first of the panel until one is clicked. */
  const [deciderJudge, setDeciderJudge] = useState<JudgeLens | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const deciderAbortRef = useRef<AbortController | null>(null)

  useEffect(() => {
    setPanelState(readPanel())
  }, [])

  const toggleJudge = useCallback((id: JudgeLens) => {
    setPanelState((current) => {
      const has = current.includes(id)
      // The panel never empties, and stops growing at the cap.
      if (has && current.length === 1) return current
      if (!has && current.length >= MAX_PANEL) return current
      const next = normalizePanel(has ? current.filter((judge) => judge !== id) : [...current, id])
      try {
        window.localStorage.setItem(OUTCOME_PANEL_STORAGE_KEY, JSON.stringify(next))
      } catch {
        // Storage blocked — the choice still holds for this page.
      }
      return next
    })
  }, [])

  const lens = panelKey(panel)
  const shared = useSharedVideoAi(videoId)
  /** Another viewer's run for this speech and panel, shown when this browser has none of its own. */
  const sharedRun = speech ? sharedOutcome(shared, speech.key, lens) : null

  // A different speech or panel shows its own last run, and abandons any run
  // still in flight for the one being left.
  useEffect(() => {
    abortRef.current?.abort()
    abortRef.current = null
    deciderAbortRef.current?.abort()
    deciderAbortRef.current = null
    setDecider(null)
    setDeciderLoading(false)
    setDeciderJudge(null)
    const cached = speech ? readCachedSpeechOutcome(videoId, speech.key, lens) : null
    setSimulation(cached?.simulation ?? null)
    setSavedAt(cached?.savedAt ?? null)
    setStatus({ state: "idle" })
    setOpen(null)
    setRedo(null)
  }, [videoId, speech, lens])

  // The shared run arrives after the first paint; it fills an empty view only.
  useEffect(() => {
    if (!sharedRun) return
    setSimulation((current) => current ?? sharedRun)
  }, [sharedRun])

  useEffect(
    () => () => {
      abortRef.current?.abort()
      deciderAbortRef.current?.abort()
    },
    [],
  )

  /** Decider's second opinion on a run. Never an error: with no answer the page keeps its own numbers. */
  const askDecider = async (result: SpeechOutcomeSimulation) => {
    if (!speech) return
    const input = buildDeciderRedoInput({ speeches, index, round, simulation: result, panel })
    if (!input) return
    deciderAbortRef.current?.abort()
    const controller = new AbortController()
    deciderAbortRef.current = controller
    setDeciderLoading(true)
    const judgement = await requestDeciderRedoJudgement(input, { signal: controller.signal })
    if (controller.signal.aborted) return
    setDecider(judgement)
    setDeciderLoading(false)
  }

  const run = async () => {
    if (!speech) return
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    setStatus({ state: "loading" })
    try {
      const result = await requestSpeechOutcomes(
        { videoTitle, round, speeches, index, panel, count, steer, roundTranscript },
        { signal: controller.signal },
      )
      if (controller.signal.aborted) return
      const now = Date.now()
      writeCachedSpeechOutcome({ videoId, speechKey: speech.key, lens, simulation: result, savedAt: now })
      void shareVideoAiResult(
        videoId,
        { kind: "outcome", key: outcomeKey(speech.key, lens), data: result },
        { replace: true },
      )
      setSimulation(result)
      setSavedAt(now)
      setStatus({ state: "idle" })
      setOpen(bestAlternativeIndex(speech.side, result))
      setDecider(null)
      onSimulated?.(speech.key)
      void askDecider(result)
    } catch (error) {
      if (controller.signal.aborted) return
      setStatus({ state: "error", message: error instanceof Error ? error.message : String(error) })
    }
  }

  const copy = async () => {
    if (!speech || !simulation) return
    try {
      await navigator.clipboard.writeText(speechOutcomesToMarkdown(speech, simulation, panel))
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      // Clipboard blocked; nothing useful to add.
    }
  }

  if (!speech) return null

  const loading = status.state === "loading"
  const best = simulation ? bestAlternativeIndex(speech.side, simulation) : -1
  const panelNames = panel.map((id) => judgeLabel(id).toLowerCase())
  const panelPhrase = panel.length === 1 ? `a ${panelNames[0]}` : `a ${panel.length}-judge panel`
  const swingFor = swingSideLabel(speech.side)
  const reading: DeciderJudgeReading | null =
    decider?.judges.find((entry) => entry.judge === deciderJudge) ?? decider?.judges[0] ?? null
  const speakerChance = (affVote: number | null) =>
    affVote === null ? null : speech.side === "neg" ? 1 - affVote : affVote
  /** Per alternative: Decider and Claude land on opposite sides for the selected judge, by a wide gap. */
  const disagreements =
    decider && reading && simulation
      ? simulation.alternatives.map((alternative, i) =>
          disagreesStrongly(
            llmAffProbability(alternative.ballot, reading.judge),
            reading.alternatives[i]?.affVote ?? null,
            decider.disagreementGap,
          ),
        )
      : []
  const redoable = simulation
    ? topRedoAlternatives(
        simulation.alternatives.map((alternative) =>
          speakerSwing(speech.side, simulation.actual.ballot, alternative.ballot),
        ),
      )
    : new Set<number>()
  const redoAlternative = simulation && redo !== null ? simulation.alternatives[redo] : undefined

  return (
    <div className="flex flex-col min-h-0 flex-1">
      <div className="shrink-0 space-y-1.5 border-b border-border px-3 py-2">
        <details className="group relative">
          <summary
            id="outcome-panel-label"
            aria-disabled={loading}
            className={`inline-flex h-6 cursor-pointer list-none items-center gap-1 rounded-md border border-border bg-background px-1.5 text-[11px] hover:bg-accent transition-colors [&::-webkit-details-marker]:hidden ${
              loading ? "pointer-events-none opacity-60" : ""
            }`}
          >
            <span className="text-muted-foreground">Judges:</span>
            <span className="max-w-[16rem] truncate font-medium">{panel.map((id) => judgeLabel(id)).join(", ")}</span>
            <ChevronDown className="h-3 w-3 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
          </summary>
          <div
            role="group"
            aria-labelledby="outcome-panel-label"
            className="absolute left-0 top-full z-20 mt-1 w-72 space-y-0.5 rounded-md border border-border bg-popover p-1 text-popover-foreground shadow-md"
          >
            {JUDGE_LENSES.map((option) => {
              const on = panel.includes(option.id)
              const locked = (on && panel.length === 1) || (!on && panel.length >= MAX_PANEL)
              return (
                <label
                  key={option.id}
                  title={option.description}
                  className={`flex cursor-pointer items-start gap-2 rounded px-1.5 py-1 text-[11px] hover:bg-accent ${
                    locked ? "cursor-default opacity-60 hover:bg-transparent" : ""
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={on}
                    disabled={loading || locked}
                    onChange={() => toggleJudge(option.id)}
                    className="mt-0.5 h-3 w-3 shrink-0 accent-foreground"
                  />
                  <span className="min-w-0">
                    <span className="block font-medium text-foreground">{option.label}</span>
                    <span className="block text-[10px] leading-snug text-muted-foreground">{option.description}</span>
                  </span>
                </label>
              )
            })}
          </div>
        </details>
        <label className="sr-only" htmlFor="outcome-steer">
          Steer the alternatives
        </label>
        <input
          id="outcome-steer"
          value={steer}
          onChange={(event) => setSteer(event.target.value)}
          disabled={loading}
          placeholder="Steer the alternatives (optional) — e.g. go for the DA instead of theory"
          className="h-6 w-full rounded-md border border-border bg-background px-1.5 text-[11px]"
        />
        <div className="flex flex-wrap items-center gap-1.5">
        <label className="sr-only" htmlFor="outcome-count">
          Alternatives
        </label>
        <select
          id="outcome-count"
          value={count}
          onChange={(event) => setCount(Number(event.target.value))}
          disabled={loading}
          className="h-6 rounded-md border border-border bg-background px-1.5 text-[11px] tabular-nums"
        >
          {Array.from({ length: MAX_ALTERNATIVES - MIN_ALTERNATIVES + 1 }, (_, i) => MIN_ALTERNATIVES + i).map((n) => (
            <option key={n} value={n}>
              {n} alternatives
            </option>
          ))}
        </select>
        <div className="ml-auto flex items-center gap-1">
          {simulation && !decider && (
            <button
              type="button"
              onClick={() => void askDecider(simulation)}
              disabled={loading || deciderLoading}
              title="Ask Perplexity's Decider model to score each alternative for each judge"
              className="inline-flex h-6 items-center gap-1 rounded-md border border-border px-1.5 text-[11px] hover:bg-accent disabled:opacity-60 transition-colors"
            >
              <Scale className="h-3 w-3" />
              {deciderLoading ? "Asking Decider…" : "Ask Decider"}
            </button>
          )}
          {simulation && (
            <button
              type="button"
              onClick={copy}
              className="inline-flex h-6 items-center gap-1 rounded-md border border-border px-1.5 text-[11px] hover:bg-accent transition-colors"
              aria-label="Copy outcomes as Markdown"
            >
              {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
              {copied ? "Copied" : "Copy"}
            </button>
          )}
          <button
            type="button"
            onClick={run}
            disabled={loading}
            className="inline-flex h-6 items-center gap-1 rounded-md bg-primary px-2 text-[11px] font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-60 transition-colors"
          >
            {simulation ? (
              <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin motion-reduce:animate-none" : ""}`} />
            ) : (
              <Sparkles className="h-3 w-3" />
            )}
            {loading ? "Simulating…" : simulation ? "Run again" : "Simulate"}
          </button>
        </div>
        </div>
        {panel.length > 1 && panel.length % 2 === 0 && (
          <p className="text-[10px] text-muted-foreground">An even panel can tie — add or drop a judge to avoid it.</p>
        )}
      </div>

      <ScrollArea className="flex-1 min-h-0">
        <div className="space-y-3 p-3" aria-live="polite" aria-busy={loading}>
          {status.state === "error" && (
            <p role="alert" className="flex items-start gap-1.5 rounded-md border border-destructive/40 bg-destructive/10 p-2 text-sm text-destructive">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              {status.message}
            </p>
          )}

          {loading && !simulation && <OutcomeSkeleton rows={count} />}

          {!simulation && !loading && status.state !== "error" && (
            <div className="space-y-1.5 text-sm text-muted-foreground">
              <p>
                What else could the <span className="font-medium text-foreground">{speech.label}</span> have done?
                Claude drafts {count} alternative {speech.side === "cx" ? "lines of questioning" : "responses"} and
                predicts how {panelPhrase} would vote after each, next to the speech as it was given.
              </p>
              <ul className="space-y-0.5 text-xs">
                {panel.map((id) => (
                  <li key={id}>
                    <span className="font-medium text-foreground">{judgeLabel(id)}:</span>{" "}
                    {JUDGE_LENSES.find((option) => option.id === id)?.description}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {simulation && (
            <div className={`space-y-3 ${loading ? "opacity-50" : ""}`}>
              <section aria-label="Predicted win probability" className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] uppercase tracking-wide text-muted-foreground">
                  <span>Aff win chance</span>
                  <span>
                    {decider ? "Decider · " : ""}Swing for {swingFor}
                  </span>
                </div>
                <BallotBar
                  label="As given"
                  ballot={simulation.actual.ballot}
                  emphasis
                  decider={reading ? { value: reading.asGiven.affVote } : undefined}
                />
                {simulation.alternatives.map((alternative, i) => (
                  <BallotBar
                    key={i}
                    label={`${i + 1}. ${alternative.title}`}
                    ballot={alternative.ballot}
                    swing={speakerSwing(speech.side, simulation.actual.ballot, alternative.ballot)}
                    best={i === best}
                    onClick={() => setOpen(i)}
                    decider={reading ? { value: reading.alternatives[i]?.affVote ?? null, flagged: disagreements[i] } : undefined}
                  />
                ))}
                {decider && reading && (
                  <>
                    <DeciderBreakdown
                      decider={decider}
                      simulation={simulation}
                      side={speech.side}
                      selected={reading.judge}
                      onSelect={setDeciderJudge}
                    />
                    <DeciderSummary
                      decider={decider}
                      reading={reading}
                      alternatives={simulation.alternatives}
                      strongest={best}
                      disagreements={disagreements}
                    />
                  </>
                )}
              </section>

              <section className="rounded-md border border-border bg-muted/30 p-2.5 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-sm font-semibold">As given</h4>
                  <WinnerChip ballot={simulation.actual.ballot} />
                </div>
                <p className="text-sm">{simulation.actual.assessment}</p>
                <p className="text-xs text-muted-foreground">
                  <span className="font-medium">RFD:</span> {simulation.actual.ballot.rfd}
                </p>
                <JudgeBallots ballot={simulation.actual.ballot} />
              </section>

              <ol className="space-y-1.5">
                {simulation.alternatives.map((alternative, i) => {
                  const swing = speakerSwing(speech.side, simulation.actual.ballot, alternative.ballot)
                  const flips = alternative.ballot.winner !== simulation.actual.ballot.winner
                  const isOpen = open === i
                  return (
                    <li key={i} className={`rounded-md border ${i === best ? "border-primary/50" : "border-border"}`}>
                      <div className="flex items-start">
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        onClick={() => setOpen(isOpen ? null : i)}
                        className="flex min-w-0 flex-1 items-start gap-2 p-2 text-left hover:bg-accent/40 transition-colors"
                      >
                        <span className="mt-px text-xs font-semibold tabular-nums text-muted-foreground">{i + 1}</span>
                        <span className="min-w-0 flex-1 space-y-0.5">
                          <span className="block text-sm font-medium leading-snug">{alternative.title}</span>
                          <span className="flex flex-wrap items-center gap-1">
                            <span className="rounded bg-muted px-1 py-px text-[11px] text-muted-foreground">
                              {alternative.approach}
                            </span>
                            {i === best && (
                              <span className="inline-flex items-center gap-0.5 rounded bg-primary/10 px-1 py-px text-[11px] text-primary">
                                <Trophy className="h-2.5 w-2.5" /> Strongest
                              </span>
                            )}
                            {flips && (
                              <span className="rounded bg-amber-500/15 px-1 py-px text-[11px] text-amber-700 dark:text-amber-300">
                                Ballot flips
                              </span>
                            )}
                            {reading && speakerChance(reading.alternatives[i]?.affVote ?? null) !== null && (
                              <span
                                className={`inline-flex items-center gap-0.5 rounded px-1 py-px text-[11px] ${
                                  reading.pickIndex === i
                                    ? "bg-sky-500/15 font-medium text-sky-700 dark:text-sky-300"
                                    : "bg-muted text-muted-foreground"
                                }`}
                                title={`Decider's chance that the ${judgeLabel(reading.judge).toLowerCase()} rules for ${swingFor} after this alternative`}
                              >
                                <Scale className="h-2.5 w-2.5" />
                                {reading.pickIndex === i ? "Decider pick " : "Decider "}
                                {Math.round((speakerChance(reading.alternatives[i]?.affVote ?? null) ?? 0) * 100)}% {swingFor}
                              </span>
                            )}
                            {disagreements[i] && (
                              <span
                                className="rounded bg-amber-500/15 px-1 py-px text-[11px] text-amber-700 dark:text-amber-300"
                                title="Decider and Claude land on opposite sides for this judge"
                              >
                                Decider disagrees
                              </span>
                            )}
                          </span>
                        </span>
                        <SwingBadge swing={swing} side={swingFor} />
                        <ChevronDown
                          className={`mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform ${isOpen ? "rotate-180" : ""}`}
                        />
                      </button>
                      {redoable.has(i) && (
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <button
                              type="button"
                              onClick={() => setRedo(i)}
                              disabled={loading}
                              aria-label={`Do the full speech: ${alternative.title}`}
                              className="m-1.5 inline-flex h-6 shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-md border border-border px-1.5 text-xs font-medium text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-60 transition-colors"
                            >
                              <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>AI Write</span>
                            </button>
                          </TooltipTrigger>
                          <TooltipContent side="left">Do the full speech</TooltipContent>
                        </Tooltip>
                      )}
                      </div>
                      {isOpen && (
                        <div className="space-y-2 border-t border-border px-2.5 py-2">
                          {alternative.outline.length > 0 && (
                            <ul className="list-disc space-y-0.5 pl-4 text-sm">
                              {alternative.outline.map((line, j) => (
                                <li key={j}>{line}</li>
                              ))}
                            </ul>
                          )}
                          {alternative.tradeoff && (
                            <p className="text-xs text-muted-foreground">
                              <span className="font-medium">Trade-off:</span> {alternative.tradeoff}
                            </p>
                          )}
                          <div className="flex items-start gap-2 rounded bg-muted/40 p-1.5">
                            <WinnerChip ballot={alternative.ballot} />
                            <p className="text-xs text-muted-foreground">{alternative.ballot.rfd}</p>
                          </div>
                          <JudgeBallots ballot={alternative.ballot} />
                        </div>
                      )}
                    </li>
                  )
                })}
              </ol>

              {simulation.keyClash.length > 0 && (
                <section className="space-y-1">
                  <h4 className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Key clash</h4>
                  <ul className="flex flex-wrap gap-1">
                    {simulation.keyClash.map((item, i) => (
                      <li key={i} className="rounded-full border border-border px-2 py-0.5 text-xs">
                        {item}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
          )}
        </div>
      </ScrollArea>

      {redoAlternative && redo !== null && (
        <SpeechRedoDialog
          open
          onOpenChange={(next) => {
            if (!next) setRedo(null)
          }}
          videoId={videoId}
          videoTitle={videoTitle}
          speeches={speeches}
          index={index}
          alternative={redoAlternative}
          otherAlternatives={simulation?.alternatives.filter((_, i) => i !== redo && redoable.has(i))}
          round={round}
          roundTranscript={roundTranscript}
        />
      )}

      <p className="flex items-start gap-1 border-t border-border px-3 py-1.5 text-[10px] text-muted-foreground shrink-0">
        <Sparkles className="mt-px h-3 w-3 shrink-0" />
        <span>
          Simulated responses and ballots are Claude's predictions from a rough transcript, not real results.
          {decider
            ? " Claude writes the alternatives; Perplexity's Decider only scores them. Its percentages are uncalibrated, so a pick is marked only above a threshold, and they sit beside Claude's."
            : ""} Each
          run is a new AI request
          {savedAt
            ? `; this one was saved in this browser ${new Date(savedAt).toLocaleString()}`
            : simulation && simulation === sharedRun
              ? "; this one was run by another viewer and is shared with everyone"
              : ""}
          .
        </span>
      </p>
    </div>
  )
}

/** The decision: the winner's chance for one judge, the vote tally for a panel. */
function WinnerChip({ ballot }: { ballot: PredictedBallot }) {
  const chance = ballot.winner === "aff" ? ballot.affWinProbability : 100 - ballot.affWinProbability
  const judges = ballot.judges ?? []
  const aff = judges.filter((judge) => judge.winner === "aff").length
  const detail =
    judges.length > 1
      ? `${Math.max(aff, judges.length - aff)}–${Math.min(aff, judges.length - aff)}`
      : `${chance}%`
  return (
    <span
      className={`shrink-0 rounded px-1.5 py-px text-[11px] font-semibold tabular-nums ${SPEECH_SIDE_STYLES[ballot.winner].solid}`}
      title={judges.length > 1 ? `Chance ${ballot.winner.toUpperCase()} takes the panel: ${chance}%` : undefined}
    >
      {ballot.winner.toUpperCase()} {detail}
    </span>
  )
}

/** Each judge's ballot on a panel: vote, confidence bar, RFD and what decided it. */
function JudgeBallots({ ballot }: { ballot: PredictedBallot }) {
  const judges = ballot.judges ?? []
  if (judges.length < 2) return null
  return (
    <ul className="grid gap-1.5 sm:grid-cols-2" aria-label="Ballots by judge">
      {judges.map((judge) => {
        const confidence = judge.winner === "aff" ? judge.affWinProbability : 100 - judge.affWinProbability
        return (
          <li key={judge.judge} className="space-y-1 rounded border border-border bg-background p-1.5">
            <div className="flex items-center justify-between gap-1">
              <span className="truncate text-xs font-medium">{judgeLabel(judge.judge)}</span>
              <span
                className={`shrink-0 rounded px-1 py-px text-[11px] font-semibold ${SPEECH_SIDE_STYLES[judge.winner].solid}`}
              >
                {judge.winner.toUpperCase()}
              </span>
            </div>
            <div className="h-1 overflow-hidden rounded-full bg-muted" title={`Confidence ${confidence}%`} aria-hidden>
              <div className={`h-full ${SPEECH_SIDE_STYLES[judge.winner].dot}`} style={{ width: `${confidence}%` }} />
            </div>
            <p className="text-xs text-muted-foreground">{judge.rfd}</p>
            {judge.decisive && (
              <p className="text-[11px] text-muted-foreground">
                <span className="font-medium">Decided on:</span> {judge.decisive}
              </p>
            )}
          </li>
        )
      })}
    </ul>
  )
}

function SwingBadge({ swing, side }: { swing: number; side: string }) {
  const tone =
    swing > 0
      ? "text-emerald-700 bg-emerald-500/10 dark:text-emerald-300"
      : swing < 0
        ? "text-rose-700 bg-rose-500/10 dark:text-rose-300"
        : "text-muted-foreground bg-muted"
  return (
    <span className={`shrink-0 rounded px-1 py-px text-[11px] font-semibold tabular-nums ${tone}`} title={`Change in ${side}'s win chance versus the speech as given`}>
      {swing > 0 ? "+" : swing < 0 ? "−" : "±"}
      {Math.abs(swing)}
    </span>
  )
}

interface BallotBarProps {
  label: string
  ballot: PredictedBallot
  swing?: number
  emphasis?: boolean
  best?: boolean
  onClick?: () => void
  /** Decider's chance of an affirmative ballot (0–1, `null` when it gave none); omitted when Decider has not answered. */
  decider?: { value: number | null; /** Decider and Claude strongly disagree on this row. */ flagged?: boolean }
}

/** One row of the chart: an aff/neg split bar with the 50% line marked. */
function BallotBar({ label, ballot, swing, emphasis, best, onClick, decider }: BallotBarProps) {
  const aff = ballot.affWinProbability
  const Row = onClick ? "button" : "div"
  return (
    <Row
      {...(onClick ? { type: "button" as const, onClick } : {})}
      className={`grid w-full ${
        decider ? "grid-cols-[minmax(0,7rem)_1fr_auto_auto]" : "grid-cols-[minmax(0,7rem)_1fr_auto]"
      } items-center gap-2 text-left ${onClick ? "rounded hover:bg-accent/40" : ""}`}
      aria-label={`${label}: affirmative ${aff}%, negative ${100 - aff}%${swing !== undefined ? `, swing ${swing}` : ""}${
        decider ? (decider.value === null ? ", Decider gave no answer" : `, Decider affirmative ${Math.round(decider.value * 100)}%`) : ""
      }`}
    >
      <span className={`truncate text-xs ${emphasis ? "font-semibold" : ""} ${best ? "text-primary" : ""}`} title={label}>
        {label}
      </span>
      <span className="relative flex h-3 overflow-hidden rounded-sm bg-muted" aria-hidden>
        <span className={`${SPEECH_SIDE_STYLES.aff.dot} transition-[width] duration-500`} style={{ width: `${aff}%` }} />
        <span className={`${SPEECH_SIDE_STYLES.neg.dot} flex-1 opacity-80`} />
        <span className="absolute inset-y-0 left-1/2 w-px bg-background" />
      </span>
      <span className="w-9 text-right text-[11px] tabular-nums text-muted-foreground" aria-hidden>
        {swing === undefined ? `${aff}%` : `${swing > 0 ? "+" : swing < 0 ? "−" : "±"}${Math.abs(swing)}`}
      </span>
      {decider && (
        <span
          className={`w-10 text-right text-[11px] tabular-nums ${
            decider.flagged ? "font-semibold text-amber-700 dark:text-amber-300" : "text-sky-700 dark:text-sky-300"
          }`}
          title={decider.flagged ? "Decider's chance of an affirmative ballot: it disagrees with Claude" : "Decider's chance of an affirmative ballot"}
          aria-hidden
        >
          {decider.value === null ? "–" : `${Math.round(decider.value * 100)}%`}
        </span>
      )}
    </Row>
  )
}

/** Decider's numbers for every judge and version: the affirmative's chance and the rubric level, with picks and disagreements marked. */
function DeciderBreakdown({
  decider,
  simulation,
  side,
  selected,
  onSelect,
}: {
  decider: DeciderRedoJudgement
  simulation: SpeechOutcomeSimulation
  side: SpeechSide
  selected: JudgeLens
  onSelect: (judge: JudgeLens) => void
}) {
  const pct = (p: number | null) => (p === null ? "–" : `${Math.round(p * 100)}%`)
  const rows = [
    { label: "As given", ballot: simulation.actual.ballot, at: (reading: DeciderJudgeReading) => reading.asGiven, index: -1 },
    ...simulation.alternatives.map((alternative, i) => ({
      label: `${i + 1}. ${alternative.title}`,
      ballot: alternative.ballot,
      at: (reading: DeciderJudgeReading) => reading.alternatives[i],
      index: i,
    })),
  ]
  return (
    <div className="overflow-x-auto rounded-md border border-sky-500/30" data-testid="decider-breakdown">
      <table className="w-full text-[11px]">
        <caption className="sr-only">Decider's chance of an affirmative ballot and rubric level, by judge</caption>
        <thead>
          <tr className="text-muted-foreground">
            <th scope="col" className="px-1.5 py-1 text-left font-normal">
              Decider by judge
            </th>
            {decider.judges.map((entry) => (
              <th key={entry.judge} scope="col" className="px-1.5 py-1 text-left font-normal">
                <button
                  type="button"
                  aria-pressed={entry.judge === selected}
                  onClick={() => onSelect(entry.judge)}
                  className={`rounded px-1 ${entry.judge === selected ? "bg-sky-500/15 font-medium text-sky-700 dark:text-sky-300" : "hover:bg-accent"}`}
                >
                  {judgeLabel(entry.judge)}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.label} className="border-t border-border/60">
              <th scope="row" className="max-w-[8rem] truncate px-1.5 py-1 text-left font-normal" title={row.label}>
                {row.label}
              </th>
              {decider.judges.map((entry) => {
                const version = row.at(entry)
                const flagged = row.index >= 0 && disagreesStrongly(llmAffProbability(row.ballot, entry.judge), version?.affVote ?? null, decider.disagreementGap)
                return (
                  <td
                    key={entry.judge}
                    className={`px-1.5 py-1 tabular-nums ${entry.judge === selected ? "bg-sky-500/5" : ""}`}
                    title={`Claude: ${Math.round(llmAffProbability(row.ballot, entry.judge) * 100)}% affirmative`}
                  >
                    <span className={flagged ? "font-semibold text-amber-700 dark:text-amber-300" : ""}>{pct(version?.affVote ?? null)}</span>
                    {version?.level != null && <span className="text-muted-foreground"> · {rubricLevelLabel(version.level)}</span>}
                    {row.index >= 0 && entry.pickIndex === row.index && (
                      <Trophy className="ml-0.5 inline h-2.5 w-2.5 text-sky-700 dark:text-sky-300" aria-label="Decider pick" />
                    )}
                    {flagged && (
                      <AlertTriangle className="ml-0.5 inline h-2.5 w-2.5 text-amber-600" aria-label="Disagrees with Claude" />
                    )}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="border-t border-border/60 px-1.5 py-1 text-[10px] text-muted-foreground">
        Chance of an affirmative ballot, then the {swingSideLabel(side)} side's rubric level. Hover a cell for Claude's number.
      </p>
    </div>
  )
}

/** What Decider concluded for the selected judge, and whether the page followed it or kept its own pick. */
function DeciderSummary({
  decider,
  reading,
  alternatives,
  strongest,
  disagreements,
}: {
  decider: DeciderRedoJudgement
  reading: DeciderJudgeReading
  alternatives: SpeechOutcomeSimulation["alternatives"]
  strongest: number
  disagreements: boolean[]
}) {
  const percent = (p: number) => `${Math.round(p * 100)}%`
  const sideLabel = swingSideLabel(decider.side)
  const model = decider.fellBack ? " (flash model)" : ""
  const judge = judgeLabel(reading.judge).toLowerCase()
  const picked = reading.pickIndex !== null ? alternatives[reading.pickIndex] : undefined
  const disagreed = disagreements.flatMap((flag, i) => (flag ? [i + 1] : []))
  return (
    <p className="flex items-start gap-1 text-[11px] text-muted-foreground" role="status">
      <Scale className="mt-px h-3 w-3 shrink-0 text-sky-700 dark:text-sky-300" />
      <span>
        {picked && reading.pickIndex !== null ? (
          <>
            For the {judge}, Decider{model} picks{" "}
            <span className="font-medium text-foreground">{reading.pickIndex + 1}. {picked.title}</span> ({percent(reading.topProbability)} for{" "}
            {sideLabel})
            {strongest >= 0 && strongest !== reading.pickIndex ? `; the simulation's strongest is ${strongest + 1}` : ""}.
          </>
        ) : (
          <>
            For the {judge}, Decider{model} is not sure enough to pick one (best is {percent(reading.topProbability)} for {sideLabel}, needs{" "}
            {percent(decider.threshold)}), so the simulation's pick stands.
          </>
        )}
        {disagreed.length > 0 && ` Decider and Claude disagree strongly on ${disagreed.length === 1 ? "alternative" : "alternatives"} ${disagreed.join(", ")}.`}
      </span>
    </p>
  )
}

function OutcomeSkeleton({ rows }: { rows: number }) {
  return (
    <div className="space-y-2 animate-pulse motion-reduce:animate-none" aria-label="Simulating">
      {Array.from({ length: rows + 1 }, (_, i) => (
        <div key={i} className="grid grid-cols-[7rem_1fr] gap-2">
          <div className="h-3 rounded bg-muted" />
          <div className="h-3 rounded bg-muted" />
        </div>
      ))}
      <div className="h-16 rounded-md bg-muted" />
    </div>
  )
}
