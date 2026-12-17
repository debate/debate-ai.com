/**
 * @fileoverview The rebuttal redo, on the round's video page: what a "Your
 * drills" card on the practice page opens (`/videos/…?redo=<drillId>`).
 *
 * The student has just watched the round above this panel. It then
 *
 *   1. shows the **AI's top 3 simulated redos** of the student's closing
 *      rebuttal (the 2NR, the 2AR…): the alternatives of the watch page's
 *      Alternatives run that help the speaker most (`topSimulatedRedos`), each
 *      with its outline and predicted swing, and the full speech to read or
 *      hear read aloud. A run already made for this speech (in this browser
 *      or shared by another viewer) shows at once; otherwise one click runs it;
 *   2. has the student **record their own redo** of the whole speech — the
 *      speech timer, set to the speech's length, records the mic, and the take
 *      plays back underneath (the same `SpeechTimer` / `SpeechRecordingPlayer`
 *      pair "Do the full speech" and a live round use);
 *   3. **turns the recording in**: that recording counts as the redo. It marks
 *      the drill's seat done (`PATCH /api/rebuttal-drills/<id>` with
 *      `recorded`), which the drill card, the playlist progress and the rank
 *      ladder all read.
 *
 * The audio itself stays in this browser, as every recording does; what the
 * drill keeps is that it was recorded, how long it ran and the transcript the
 * browser's speech recognition caught, which is what the AI judge reads.
 * Renders nothing without `?redo=` in the address.
 * @module components/watch/WatchRebuttalRedo
 */

"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { AlertTriangle, CheckCircle2, Loader2, Mic, Pause, Play, Send, Sparkles } from "lucide-react"
import { SpeechRecordingPlayer, SpeechTimer, type SpeechTimerState } from "@debate-ai/timer"
import type { RoundSpeech } from "../../../lib/round-speeches"
import {
  DEFAULT_JUDGE_LENS,
  MAX_ALTERNATIVES,
  panelKey,
  type RoundContext,
  type SpeechOutcomeSimulation,
} from "../../../lib/speech-outcomes"
import { requestSpeechOutcomes } from "../../../lib/speech-outcomes-client"
import { redoSpeechMinutes } from "../../../lib/speech-redo"
import { requestSpeechRedo } from "../../../lib/speech-redo-client"
import {
  MIN_RECORDED_REDO_SECONDS,
  fetchRedoDrill,
  readSavedRedoRecording,
  recordingCounts,
  redoDrillIdFromSearch,
  redoOpen,
  redoRecordingName,
  submitRecordedRedo,
  topSimulatedRedos,
  viewerSeat,
  withRedoSpeech,
  type RedoDrill,
  type SavedRedoRecording,
  type SimulatedRedo,
} from "../../../lib/rebuttal-redo-drill"
import { readCachedSpeechOutcome, writeCachedSpeechOutcome } from "../../../state/speechOutcomeCache"
import { shareVideoAiResult, sharedOutcome, useSharedVideoAi } from "../../../state/sharedVideoAi"
import { outcomeKey } from "../../../lib/shared-video-ai"

/** Where "back to my drills" goes. */
export const REBUTTAL_DRILLS_HREF = "/practice/debates?section=drills"

/** The AI's judge for the redo simulation: the flow judge, as the Alternatives view starts with. */
const REDO_LENS = panelKey([DEFAULT_JUDGE_LENS])

/** A model's Markdown speech as plain text, for the page and for reading aloud. */
export function plainSpeech(markdown: string): string {
  return markdown
    .replace(/^[ \t]{0,3}#{1,6}[ \t]*/gm, "")
    .replace(/^[ \t]{0,3}>[ \t]?/gm, "")
    .replace(/^[ \t]*[-*+][ \t]+/gm, "")
    .replace(/(\*\*|__|\*|`)/g, "")
    .replace(/\b_([^_\n]+)_\b/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
}

function formatClock(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds))
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`
}

/** Reads a speech aloud with the browser's voice; returns a stopper, or `null` when there is no voice. */
function speakAloud(text: string, onEnd: () => void): (() => void) | null {
  if (typeof window === "undefined" || !("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") return null
  const utterance = new SpeechSynthesisUtterance(text)
  utterance.onend = onEnd
  utterance.onerror = onEnd
  window.speechSynthesis.cancel()
  window.speechSynthesis.speak(utterance)
  return () => window.speechSynthesis.cancel()
}

export interface WatchRebuttalRedoProps {
  videoId: string
  videoTitle?: string
  speeches: RoundSpeech[]
  round?: RoundContext
  /** The whole round's captions, sent when the speech has nothing of its own. */
  roundTranscript?: string
  /** Injected for tests; default to the app's APIs. */
  loadDrill?: typeof fetchRedoDrill
  submitRedo?: typeof submitRecordedRedo
  simulate?: typeof requestSpeechOutcomes
  writeSpeech?: typeof requestSpeechRedo
}

type Load = { state: "loading" } | { state: "signed-out" } | { state: "error"; message: string } | { state: "ready"; drill: RedoDrill }
type Work = { state: "idle" } | { state: "busy" } | { state: "error"; message: string }

function RedoCard({
  rank,
  redo,
  speechLabel,
  full,
  work,
  speaking,
  onRead,
  onListen,
}: {
  rank: number
  redo: SimulatedRedo
  speechLabel: string
  full: string | undefined
  work: Work
  speaking: boolean
  onRead: () => void
  onListen: () => void
}) {
  const { alternative, swing } = redo
  const busy = work.state === "busy"
  return (
    <li className="space-y-2 rounded-md border border-border p-2.5" data-testid="simulated-redo">
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary text-[11px] font-semibold text-primary-foreground">
          {rank}
        </span>
        <h4 className="min-w-0 flex-1 text-sm font-medium">{alternative.title}</h4>
        <span className="rounded-full border border-border px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-muted-foreground">
          {alternative.approach}
        </span>
        <span
          className={`text-[11px] tabular-nums ${swing > 0 ? "text-green-700 dark:text-green-400" : "text-muted-foreground"}`}
          title="Predicted change in your side's win probability over the speech as given"
        >
          {swing > 0 ? "+" : ""}
          {Math.round(swing)} pts
        </span>
      </div>
      {alternative.outline.length > 0 && (
        <ul className="list-disc space-y-0.5 pl-5 text-xs">
          {alternative.outline.map((line, i) => (
            <li key={i}>{line}</li>
          ))}
        </ul>
      )}
      {alternative.tradeoff && (
        <p className="text-xs text-muted-foreground">
          <span className="font-medium">Trade-off:</span> {alternative.tradeoff}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={onRead}
          disabled={busy || full !== undefined}
          className="inline-flex h-7 items-center gap-1 rounded-md border border-border px-2 text-xs hover:bg-accent disabled:opacity-60 transition-colors"
        >
          {busy && full === undefined ? <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" /> : <Sparkles className="h-3.5 w-3.5" />}
          {full !== undefined ? `Full ${speechLabel} below` : `Read the full ${speechLabel}`}
        </button>
        <button
          type="button"
          onClick={onListen}
          disabled={busy}
          className="inline-flex h-7 items-center gap-1 rounded-md border border-border px-2 text-xs hover:bg-accent disabled:opacity-60 transition-colors"
        >
          {speaking ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          {speaking ? "Stop" : "Listen"}
        </button>
      </div>
      {work.state === "error" && (
        <p role="alert" className="text-xs text-destructive">
          {work.message}
        </p>
      )}
      {full !== undefined && (
        <p className="max-h-72 overflow-y-auto whitespace-pre-wrap rounded bg-muted/40 p-2 text-xs leading-relaxed" data-testid="simulated-redo-speech">
          {full}
        </p>
      )}
    </li>
  )
}

export function WatchRebuttalRedo({
  videoId,
  videoTitle,
  speeches,
  round,
  roundTranscript,
  loadDrill = fetchRedoDrill,
  submitRedo = submitRecordedRedo,
  simulate = requestSpeechOutcomes,
  writeSpeech = requestSpeechRedo,
}: WatchRebuttalRedoProps) {
  const [drillId, setDrillId] = useState<string | null>(null)
  const [load, setLoad] = useState<Load>({ state: "loading" })
  useEffect(() => {
    setDrillId(redoDrillIdFromSearch(window.location.search))
  }, [videoId])

  useEffect(() => {
    if (!drillId) return
    let cancelled = false
    setLoad({ state: "loading" })
    loadDrill(drillId)
      .then((drill) => {
        if (!cancelled) setLoad(drill ? { state: "ready", drill } : { state: "signed-out" })
      })
      .catch((error: unknown) => {
        if (!cancelled) setLoad({ state: "error", message: error instanceof Error ? error.message : "Could not load this drill." })
      })
    return () => {
      cancelled = true
    }
  }, [drillId, loadDrill])

  const drill = load.state === "ready" ? load.drill : null
  const target = useMemo(
    () => (drill ? withRedoSpeech(speeches, drill.viewerSide, drill.speech) : null),
    [drill, speeches],
  )
  const speech = target ? target.speeches[target.index] : undefined
  const shared = useSharedVideoAi(videoId)
  const sharedRun = speech ? sharedOutcome(shared, speech.key, REDO_LENS) : null

  const [simulation, setSimulation] = useState<SpeechOutcomeSimulation | null>(null)
  const [simWork, setSimWork] = useState<Work>({ state: "idle" })
  const simAbort = useRef<AbortController | null>(null)

  // A run already made for this speech shows at once: this browser's, else another viewer's.
  useEffect(() => {
    if (!speech) return
    const cached = readCachedSpeechOutcome(videoId, speech.key, REDO_LENS)
    setSimulation((current) => current ?? cached?.simulation ?? null)
  }, [videoId, speech?.key]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (sharedRun) setSimulation((current) => current ?? sharedRun)
  }, [sharedRun])
  useEffect(() => () => simAbort.current?.abort(), [])

  const runSimulation = async () => {
    if (!target || !speech) return
    simAbort.current?.abort()
    const controller = new AbortController()
    simAbort.current = controller
    setSimWork({ state: "busy" })
    try {
      const result = await simulate(
        {
          videoTitle,
          round,
          speeches: target.speeches,
          index: target.index,
          panel: [DEFAULT_JUDGE_LENS],
          count: MAX_ALTERNATIVES,
          roundTranscript,
        },
        { signal: controller.signal },
      )
      if (controller.signal.aborted) return
      writeCachedSpeechOutcome({ videoId, speechKey: speech.key, lens: REDO_LENS, simulation: result, savedAt: Date.now() })
      void shareVideoAiResult(videoId, { kind: "outcome", key: outcomeKey(speech.key, REDO_LENS), data: result }, { replace: true })
      setSimulation(result)
      setSimWork({ state: "idle" })
    } catch (error) {
      if (controller.signal.aborted) return
      setSimWork({ state: "error", message: error instanceof Error ? error.message : String(error) })
    }
  }

  const redos = useMemo(() => (simulation && speech ? topSimulatedRedos(speech.side, simulation) : []), [simulation, speech])
  const [fullSpeeches, setFullSpeeches] = useState<Record<number, string>>({})
  const [cardWork, setCardWork] = useState<Record<number, Work>>({})
  const [speaking, setSpeaking] = useState<number | null>(null)
  const stopSpeaking = useRef<(() => void) | null>(null)
  useEffect(
    () => () => {
      stopSpeaking.current?.()
    },
    [],
  )

  const readFull = async (redo: SimulatedRedo): Promise<string | null> => {
    const known = fullSpeeches[redo.index]
    if (known !== undefined) return known
    if (!target) return null
    setCardWork((work) => ({ ...work, [redo.index]: { state: "busy" } }))
    try {
      const markdown = await writeSpeech({
        videoTitle,
        round,
        speeches: target.speeches,
        index: target.index,
        alternative: redo.alternative,
        otherAlternatives: redos.filter((other) => other.index !== redo.index).map((other) => other.alternative),
        roundTranscript,
      })
      const text = plainSpeech(markdown)
      setFullSpeeches((all) => ({ ...all, [redo.index]: text }))
      setCardWork((work) => ({ ...work, [redo.index]: { state: "idle" } }))
      return text
    } catch (error) {
      setCardWork((work) => ({ ...work, [redo.index]: { state: "error", message: error instanceof Error ? error.message : String(error) } }))
      return null
    }
  }

  const listen = async (redo: SimulatedRedo) => {
    if (speaking === redo.index) {
      stopSpeaking.current?.()
      stopSpeaking.current = null
      setSpeaking(null)
      return
    }
    const text = await readFull(redo)
    if (!text) return
    stopSpeaking.current?.()
    const stop = speakAloud(text, () => setSpeaking((current) => (current === redo.index ? null : current)))
    if (!stop) {
      setCardWork((work) => ({ ...work, [redo.index]: { state: "error", message: "This browser can't read aloud — read the speech instead." } }))
      return
    }
    stopSpeaking.current = stop
    setSpeaking(redo.index)
  }

  const recordingName = drillId ? redoRecordingName(drillId) : "rebuttal-redo"
  const minutes = speech ? redoSpeechMinutes(speech, round?.format) : 5
  const recordingLabel = `${drill?.speech ?? "Rebuttal"} redo`
  const timerSpeeches = useMemo(() => [{ name: recordingName, time: minutes, secondary: drill?.viewerSide === "neg" }], [recordingName, minutes, drill?.viewerSide])
  const [time, setTime] = useState(minutes * 60_000)
  const [timerState, setTimerState] = useState<SpeechTimerState["state"]>({ name: "paused" })
  const [recordingEnabled, setRecordingEnabled] = useState(true)
  const [micDeviceId, setMicDeviceId] = useState<string | undefined>(undefined)
  useEffect(() => {
    setTime(minutes * 60_000)
    setTimerState({ name: "paused" })
  }, [minutes, recordingName])

  const [saved, setSaved] = useState<SavedRecordingState>(null)
  useEffect(() => {
    if (!drillId) return
    const refresh = () => setSaved(readSavedRedoRecording(drillId))
    refresh()
    window.addEventListener("debate-recording-saved", refresh)
    return () => window.removeEventListener("debate-recording-saved", refresh)
  }, [drillId])
  useEffect(() => {
    if (load.state !== "ready" || !redoOpen(load.drill)) setTimerState((state) => (state.name === "running" ? { name: "paused" } : state))
  }, [load])

  const [submit, setSubmit] = useState<Work>({ state: "idle" })
  const turnIn = async () => {
    if (!drillId) return
    const recording = readSavedRedoRecording(drillId)
    setSaved(recording)
    if (!recordingCounts(recording)) {
      setSubmit({ state: "error", message: `Record at least ${formatClock(MIN_RECORDED_REDO_SECONDS)} of your redo first.` })
      return
    }
    setSubmit({ state: "busy" })
    try {
      const updated = await submitRedo(drillId, recording as SavedRedoRecording)
      setLoad({ state: "ready", drill: updated })
      setSubmit({ state: "idle" })
    } catch (error) {
      setSubmit({ state: "error", message: error instanceof Error ? error.message : String(error) })
    }
  }

  if (!drillId) return null

  const shell = (children: React.ReactNode) => (
    <section
      aria-label="Rebuttal redo"
      className="space-y-3 rounded-lg border border-primary/30 bg-card p-3 text-card-foreground"
      data-testid="rebuttal-redo"
    >
      {children}
    </section>
  )

  if (load.state === "loading") {
    return shell(
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" /> Loading your rebuttal redo…
      </p>,
    )
  }
  if (load.state === "signed-out") {
    return shell(
      <p className="text-sm text-muted-foreground">
        <a href="/login" className="font-medium text-primary underline-offset-2 hover:underline">
          Sign in
        </a>{" "}
        to redo this rebuttal and have your recording count.
      </p>,
    )
  }
  if (load.state === "error") {
    return shell(
      <p role="alert" className="flex items-start gap-1.5 text-sm text-destructive">
        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {load.message}
      </p>,
    )
  }

  const { drill: current } = load
  if (current.videoId !== videoId) {
    return shell(
      <p className="text-sm text-muted-foreground">
        This redo is for another round.{" "}
        <a href={`/videos/watch/${encodeURIComponent(current.videoId)}?redo=${encodeURIComponent(current.id)}`} className="font-medium text-primary underline-offset-2 hover:underline">
          Open its video page
        </a>
        .
      </p>,
    )
  }

  const sideLabel = current.viewerSide === "aff" ? "Aff" : "Neg"
  const seat = viewerSeat(current)
  if (!redoOpen(current)) {
    return shell(
      <div className="space-y-1">
        <p className="flex items-center gap-1.5 text-sm font-medium" data-testid="rebuttal-redo-done">
          <CheckCircle2 className="h-4 w-4 text-primary" aria-hidden="true" />
          {seat.submitted
            ? `Your ${sideLabel} ${current.speech} is redone${seat.recorded ? " — your recording counts" : ""}.`
            : "This drill is no longer open."}
        </p>
        <p className="text-xs text-muted-foreground">
          It shows as done on your drill card and in your playlist progress.{" "}
          <a href={REBUTTAL_DRILLS_HREF} className="font-medium text-primary underline-offset-2 hover:underline">
            Back to your drills
          </a>
        </p>
      </div>,
    )
  }

  const speechLabel = current.speech
  const savedSeconds = saved?.seconds ?? 0
  const counts = recordingCounts(saved)
  return shell(
    <>
      <header className="space-y-0.5">
        <h2 className="flex items-center gap-1.5 text-base font-semibold">
          <Mic className="h-4 w-4" aria-hidden="true" /> Redo the {sideLabel} {speechLabel}
          {current.vsAi ? <span className="text-xs font-normal text-muted-foreground">· vs AI</span> : null}
        </h2>
        <p className="text-xs text-muted-foreground">
          Watch the round above, see how the AI would redo it, then record your own {minutes}-minute {speechLabel}. Turning your recording in
          counts as the redo.
        </p>
      </header>

      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-sm font-semibold">1. The AI's top 3 redos</h3>
          {simulation && (
            <button
              type="button"
              onClick={() => void runSimulation()}
              disabled={simWork.state === "busy"}
              className="ml-auto inline-flex h-6 items-center gap-1 rounded-md border border-border px-1.5 text-[11px] hover:bg-accent disabled:opacity-60 transition-colors"
            >
              Simulate again
            </button>
          )}
        </div>
        {!simulation && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void runSimulation()}
              disabled={simWork.state === "busy" || !speech}
              className="inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-60 transition-colors"
            >
              {simWork.state === "busy" ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              {simWork.state === "busy" ? "Simulating the redos…" : "Simulate the AI's top 3 redos"}
            </button>
            <p className="text-[11px] text-muted-foreground">One AI request, from the round's transcript.</p>
          </div>
        )}
        {simWork.state === "error" && (
          <p role="alert" className="flex items-start gap-1.5 text-xs text-destructive">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {simWork.message}
          </p>
        )}
        {simulation && redos.length > 0 && (
          <ol className="space-y-2" aria-live="polite">
            {redos.map((redo, i) => (
              <RedoCard
                key={redo.index}
                rank={i + 1}
                redo={redo}
                speechLabel={speechLabel}
                full={fullSpeeches[redo.index]}
                work={cardWork[redo.index] ?? { state: "idle" }}
                speaking={speaking === redo.index}
                onRead={() => void readFull(redo)}
                onListen={() => void listen(redo)}
              />
            ))}
          </ol>
        )}
        <p className="text-[10px] text-muted-foreground">
          Simulated by Claude from a rough transcript — a starting point, not a script. Redo it in your own words.
        </p>
      </div>

      <div className="space-y-2 border-t border-border pt-3">
        <h3 className="text-sm font-semibold">
          2. Record your {sideLabel} {speechLabel}
        </h3>
        <div className="flex flex-wrap items-center gap-3">
          <SpeechTimer
            speeches={timerSpeeches}
            resetTimeIndex={0}
            time={time}
            state={timerState}
            onResetTimeIndexChange={() => {}}
            onTimeChange={setTime}
            onStateChange={setTimerState}
            speechLabel={recordingLabel}
            micDeviceId={micDeviceId}
            onMicDeviceIdChange={setMicDeviceId}
            recordingEnabled={recordingEnabled}
            onRecordingEnabledChange={setRecordingEnabled}
            compact
          />
          <p className="min-w-[10rem] flex-1 text-[11px] text-muted-foreground">
            {minutes} min speech. {recordingEnabled ? "Starting the timer records your mic." : "Mic is off — turn it on or nothing is recorded."}
          </p>
        </div>
        <div className="w-full min-w-0 empty:hidden">
          <SpeechRecordingPlayer
            speechName={recordingName}
            speechLabel={recordingLabel}
            className="w-full"
            micDeviceId={micDeviceId}
            onMicDeviceChange={setMicDeviceId}
            recordingEnabled={recordingEnabled}
            onRecordingEnabledChange={setRecordingEnabled}
            onResetSpeechTime={() => {
              setTime(minutes * 60_000)
              setTimerState({ name: "paused" })
            }}
          />
        </div>
      </div>

      <div className="space-y-2 border-t border-border pt-3">
        <h3 className="text-sm font-semibold">3. Turn it in</h3>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void turnIn()}
            disabled={submit.state === "busy" || !counts}
            className="inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-60 transition-colors"
          >
            {submit.state === "busy" ? <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" /> : <Send className="h-3.5 w-3.5" />}
            Turn in my recording
          </button>
          <p className="text-[11px] text-muted-foreground" data-testid="redo-recording-status">
            {saved
              ? counts
                ? `Recorded ${formatClock(savedSeconds)} — this counts as your redo.`
                : `Recorded ${formatClock(savedSeconds)} — record at least ${formatClock(MIN_RECORDED_REDO_SECONDS)} to count.`
              : "Nothing recorded yet."}
          </p>
        </div>
        {submit.state === "error" && (
          <p role="alert" className="flex items-start gap-1.5 text-xs text-destructive">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {submit.message}
          </p>
        )}
        <p className="text-[10px] text-muted-foreground">
          Your audio stays in this browser; the drill keeps that you recorded it, how long it ran and the transcript the judge reads.
        </p>
      </div>
    </>,
  )
}

type SavedRecordingState = SavedRedoRecording | null

export default WatchRebuttalRedo
