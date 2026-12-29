"use client"

/**
 * @fileoverview flow2: a one-page Public Forum flow for first-time judges.
 * Step 1 sets up the round and coaches each speech with a timer, step 2 is the
 * flow (one sheet per team, one row per argument), step 3 helps write the
 * ballot. The round being written saves in this browser; **Save round** keeps a
 * copy that syncs to a signed-in judge's account; the optional AI summary goes
 * to OpenRouter under the judge's own account.
 *
 * @module debate-flow2/Flow2App
 */

import { type RefObject, useCallback, useEffect, useMemo, useRef, useState } from "react"
import { type ReadAccountStatuses, SavedRoundsPanel } from "./SavedRounds"
import { exampleRound } from "./lib/example-round"
import {
  OPENROUTER_KEY_STORAGE,
  PKCE_VERIFIER_STORAGE,
  authorizeUrl,
  challengeFor,
  createVerifier,
  exchangeCode,
  requestSummary,
  summaryPrompt,
} from "./lib/openrouter"
import {
  type FlowCell,
  type RoundState,
  type SheetView,
  ROUND_STORAGE_KEY,
  addRow,
  cellAt,
  currentSpeech,
  decisionSummary,
  findHints,
  flowAsText,
  newRound,
  parseRound,
  removeRow,
  updateCell,
} from "./lib/round-state"
import { SAVED_ROUND_LINK_PARAM, parseSavedRoundLinkId } from "./lib/saved-round-links"
import {
  type SavedRound,
  canAutoSave,
  deleteSavedRound,
  hasContent,
  hasUnsavedWork,
  isSavedRoundsStorageEvent,
  listSavedRounds,
  openSavedRound,
  sameWork,
  saveRound,
  savedCopyChanged,
  withWorkOf,
} from "./lib/saved-rounds"
import {
  PREP_SECONDS,
  type Side,
  type Speech,
  cellPlaceholder,
  coachingFor,
  otherSide,
  sheetColumns,
  sheetForSpeech,
  sideName,
  speakingOrder,
} from "./lib/speeches"
import { currentPfTopic } from "./lib/topic"
import { formatClock, playChime, useCountdown } from "./lib/use-countdown"
import { useOnLeave } from "./lib/use-on-leave"

function freshRound(): RoundState {
  const topic = currentPfTopic()
  return newRound(topic?.text ?? "", topic?.source ?? "")
}

function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

function writeStorage(key: string, value: string | null): boolean {
  try {
    if (value === null) window.localStorage.removeItem(key)
    else window.localStorage.setItem(key, value)
    return true
  } catch {
    return false
  }
}

/** How long the judge must pause before edits to an already saved round are saved. */
export const AUTO_SAVE_DELAY_MS = 2_000

interface Flow2AppProps {
  /** Lets a host page with accounts show which saved rounds have reached the judge's. Keep it stable between renders. */
  readAccountStatuses?: ReadAccountStatuses
}

/** The whole flow2 page. */
export function Flow2App({ readAccountStatuses }: Flow2AppProps = {}) {
  const [round, setRound] = useState<RoundState | null>(null)
  const [saveFailed, setSaveFailed] = useState(false)
  const [orKey, setOrKey] = useState<string | null>(null)
  const [orPanel, setOrPanel] = useState(false)
  const [orStatus, setOrStatus] = useState<string>("")
  /** The round this browser hasn't stored yet; `null` once it has. */
  const unwritten = useRef<RoundState | null>(null)

  // Load the saved round and finish an OpenRouter sign-in after mount, so the
  // server render and the first client render match.
  useEffect(() => {
    setRound(parseRound(readStorage(ROUND_STORAGE_KEY)) ?? freshRound())
    setOrKey(readStorage(OPENROUTER_KEY_STORAGE))
    const url = new URL(window.location.href)
    const code = url.searchParams.get("code")
    if (!code) return
    url.searchParams.delete("code")
    window.history.replaceState(null, "", url.toString())
    let verifier: string | null = null
    try {
      verifier = window.sessionStorage.getItem(PKCE_VERIFIER_STORAGE)
      window.sessionStorage.removeItem(PKCE_VERIFIER_STORAGE)
    } catch {
      verifier = null
    }
    if (!verifier) {
      setOrStatus("That OpenRouter sign-in expired. Connect again.")
      setOrPanel(true)
      return
    }
    setOrStatus("Finishing OpenRouter sign-in…")
    exchangeCode(code, verifier)
      .then((key) => {
        writeStorage(OPENROUTER_KEY_STORAGE, key)
        setOrKey(key)
        setOrStatus("Connected to OpenRouter.")
      })
      .catch((err: unknown) => {
        setOrStatus(err instanceof Error ? err.message : "OpenRouter sign-in failed. Try again.")
        setOrPanel(true)
      })
  }, [])

  useEffect(() => {
    if (!round) return
    unwritten.current = round
    const handle = setTimeout(() => {
      unwritten.current = null
      setSaveFailed(!writeStorage(ROUND_STORAGE_KEY, JSON.stringify(round)))
    }, 300)
    return () => clearTimeout(handle)
  }, [round])

  if (!round) {
    return (
      <div className="flow2">
        <p className="f2-loading">Opening your flow…</p>
      </div>
    )
  }

  return (
    <Flow2Page
      round={round}
      setRound={setRound}
      unwritten={unwritten}
      saveFailed={saveFailed}
      orKey={orKey}
      setOrKey={setOrKey}
      orPanel={orPanel}
      setOrPanel={setOrPanel}
      orStatus={orStatus}
      setOrStatus={setOrStatus}
      readAccountStatuses={readAccountStatuses}
    />
  )
}

type SetRound = (update: (prev: RoundState | null) => RoundState | null) => void

interface PageProps {
  round: RoundState
  setRound: SetRound
  unwritten: RefObject<RoundState | null>
  saveFailed: boolean
  orKey: string | null
  setOrKey: (key: string | null) => void
  orPanel: boolean
  setOrPanel: (open: boolean) => void
  orStatus: string
  setOrStatus: (status: string) => void
  readAccountStatuses?: ReadAccountStatuses
}

function Flow2Page({
  round,
  setRound,
  unwritten,
  saveFailed,
  orKey,
  setOrKey,
  orPanel,
  setOrPanel,
  orStatus,
  setOrStatus,
  readAccountStatuses,
}: PageProps) {
  const [saveStatus, setSaveStatus] = useState("")
  const update = useCallback(
    (fn: (r: RoundState) => RoundState) => {
      setRound((prev) => (prev ? fn(prev) : prev))
      setSaveStatus("")
    },
    [setRound],
  )
  const order = useMemo(() => speakingOrder(round.firstSide), [round.firstSide])
  const speech = currentSpeech(round)

  const [savedRounds, setSavedRounds] = useState<SavedRound[]>(listSavedRounds)
  const [linkedId] = useState(() =>
    parseSavedRoundLinkId(new URLSearchParams(window.location.search).get(SAVED_ROUND_LINK_PARAM)),
  )
  const [showSaved, setShowSaved] = useState(linkedId !== null)
  const unsaved = useMemo(() => hasUnsavedWork(round, savedRounds), [round, savedRounds])
  const isSaved = !unsaved && hasContent(round)

  // Auto-save replaces what was saved, so the saved round is kept here as it was
  // when opened (or when the page loaded with it), for **Undo changes**. A round
  // first saved on this page has none: undoing would wipe the flow being written.
  const [opened, setOpened] = useState<RoundState | null>(() => {
    const copy = savedRounds.find((s) => s.id === round.savedId)
    return copy && !savedCopyChanged(round, savedRounds) ? openSavedRound(copy) : null
  })
  const [undone, setUndone] = useState<RoundState | null>(null)
  const original = opened?.savedId === round.savedId ? opened : null
  const changedSinceOpened = useMemo(() => original !== null && !sameWork(original, round), [original, round])
  const canRedo = original !== null && !changedSinceOpened && undone !== null

  // Another tab, or the account sync (which dispatches the same event here).
  useEffect(() => {
    const refresh = (event: StorageEvent) => {
      if (isSavedRoundsStorageEvent(event)) setSavedRounds(listSavedRounds())
    }
    window.addEventListener("storage", refresh)
    return () => window.removeEventListener("storage", refresh)
  }, [])

  /** The round last put in the saved list, as it was before it got its new `savedAt`. */
  const stored = useRef<RoundState | null>(null)

  /** Saves the round on screen; `null` when the browser wouldn't store it. */
  const store = useCallback(() => {
    const result = saveRound(round)
    if (!result) {
      setSaveStatus("This browser wouldn't save the round. Its storage may be full or blocked.")
      return null
    }
    const { savedId, savedAt } = result.round
    // Written now, not after the usual delay: a page closed in between would
    // come back with the old `savedAt` and take its own save for someone else's.
    writeStorage(ROUND_STORAGE_KEY, JSON.stringify(result.round))
    stored.current = round
    unwritten.current = null
    setRound((prev) => (prev ? { ...prev, savedId, savedAt } : prev))
    setSavedRounds(listSavedRounds())
    return result
  }, [round, setRound, unwritten])

  /** Saves edits to an already saved round. Checks storage, as another tab may have just written it. */
  const autoSave = useCallback(() => canAutoSave(round, listSavedRounds()) && store() !== null, [round, store])

  const autoSavable = useMemo(() => canAutoSave(round, savedRounds), [round, savedRounds])
  useEffect(() => {
    if (!autoSavable) return
    const timer = setTimeout(autoSave, AUTO_SAVE_DELAY_MS)
    return () => clearTimeout(timer)
  }, [autoSavable, autoSave])

  // Leaving within the pause would drop both timers. Only what is still waiting
  // is written: another tab may have written its own round since this one's.
  useOnLeave(() => {
    // Just saved, but not rendered again yet: its `savedAt` here is out of date.
    if (stored.current === round || autoSave() || !unwritten.current) return
    writeStorage(ROUND_STORAGE_KEY, JSON.stringify(unwritten.current))
    unwritten.current = null
  })

  const save = () => {
    const result = store()
    if (!result) return
    setSaveStatus(
      result.outcome === "copy"
        ? "The saved round was changed somewhere else, so yours was saved beside it."
        : "Round saved.",
    )
  }

  /** Swaps the round on screen, asking first when that would lose work. `null` when the judge says no. */
  const replaceRound = (next: () => RoundState, question: string) => {
    if (unsaved && !autoSave() && !window.confirm(`${question} The round on screen isn't saved and will be lost.`)) return null
    const replacement = next()
    setRound(() => replacement)
    setSaveStatus("")
    return replacement
  }
  const openSaved = (saved: SavedRound) => {
    // Re-read: replacing the round may have just saved edits to this very entry.
    const latest = () => listSavedRounds().find((s) => s.id === saved.id) ?? saved
    const next = replaceRound(() => openSavedRound(latest()), `Open "${saved.title}"?`)
    if (!next) return
    setOpened(next)
    setUndone(null)
    setShowSaved(false)
  }
  const undoChanges = () => {
    if (!original) return
    if (!window.confirm("Undo every change made since you opened this round?")) return
    setUndone(round)
    update((r) => withWorkOf(r, original))
    setSaveStatus("The round is back to how it was when you opened it.")
  }
  const redoChanges = () => {
    if (!undone) return
    update((r) => withWorkOf(r, undone))
    setUndone(null)
    setSaveStatus("Your changes are back.")
  }
  const removeSaved = (saved: SavedRound) => {
    if (!window.confirm(`Delete "${saved.title}" from your saved rounds? If you're signed in, this also deletes it from your account.`)) return
    setSaveStatus(deleteSavedRound(saved.id) ? "Saved round deleted." : "This browser wouldn't delete the saved round.")
    setSavedRounds(listSavedRounds())
  }

  const goToSpeech = (index: number) =>
    update((r) => {
      const next = Math.min(Math.max(index, 0), order.length - 1)
      const target = sheetForSpeech(order[next]!)
      return { ...r, speechIndex: next, view: r.focus && target ? target : r.view }
    })

  const startNew = () => void replaceRound(freshRound, "Start a new round?")
  const loadExample = () => void replaceRound(exampleRound, "Open the example round?")

  return (
    <div className="flow2">
      <header className="f2-card f2-header">
        <div>
          <h1 className="f2-title">
            flow2 <span className="f2-flower" aria-hidden>🌼</span>
          </h1>
          <p className="f2-tagline">Public Forum flowing, one speech at a time. Never judged before? Start here.</p>
        </div>
        <nav className="f2-actions no-print" aria-label="Round actions">
          <button type="button" className="f2-btn f2-btn-strong" onClick={save} disabled={!unsaved}>
            {isSaved ? "Saved ✓" : savedRounds.some((s) => s.id === round.savedId) ? "Save changes" : "Save round"}
          </button>
          {changedSinceOpened ? (
            <button type="button" className="f2-btn" onClick={undoChanges}>
              Undo changes
            </button>
          ) : canRedo ? (
            <button type="button" className="f2-btn" onClick={redoChanges}>
              Redo changes
            </button>
          ) : null}
          <button
            type="button"
            className="f2-btn"
            onClick={() => setShowSaved(!showSaved)}
            aria-expanded={showSaved}
            aria-controls="f2-saved"
          >
            Saved rounds{savedRounds.length ? ` (${savedRounds.length})` : ""}
          </button>
          <button type="button" className="f2-btn" onClick={() => setOrPanel(!orPanel)} aria-expanded={orPanel}>
            {orKey ? "OpenRouter ✓" : "Connect to OpenRouter"}
          </button>
          <button type="button" className="f2-btn" onClick={loadExample}>
            Example round
          </button>
          <button type="button" className="f2-btn" onClick={startNew}>
            New round
          </button>
          <button type="button" className="f2-btn" onClick={() => window.print()}>
            Print
          </button>
        </nav>
        {orPanel ? (
          <OpenRouterPanel orKey={orKey} setOrKey={setOrKey} status={orStatus} setStatus={setOrStatus} />
        ) : orStatus ? (
          <p className="f2-status no-print" role="status">
            {orStatus}
          </p>
        ) : null}
        {unsaved && savedCopyChanged(round, savedRounds) ? (
          <p className="f2-status no-print" role="status">
            This saved round was changed in another tab or on another device, so your edits aren't being saved to it.
            Press Save changes to keep both.
          </p>
        ) : null}
        {saveStatus ? (
          <p className="f2-status no-print" role="status">
            {saveStatus}
          </p>
        ) : null}
      </header>

      {showSaved ? (
        <SavedRoundsPanel
          rounds={savedRounds}
          openId={round.savedId}
          linkedId={linkedId}
          readAccountStatuses={readAccountStatuses}
          onOpen={openSaved}
          onDelete={removeSaved}
        />
      ) : null}

      <section className="f2-card" aria-labelledby="f2-setup">
        <div className="f2-section-head">
          <h2 id="f2-setup">1 · Set up the round</h2>
          <span className={saveFailed ? "f2-save f2-save-bad" : "f2-save"}>
            {saveFailed ? "⚠ couldn't save on this device" : "✓ saves on this device"}
          </span>
        </div>
        <div className="f2-setup-grid">
          <div className="f2-setup-fields">
            <label className="f2-label" htmlFor="f2-topic">
              Resolution
            </label>
            <textarea
              id="f2-topic"
              className="f2-input f2-topic"
              rows={3}
              value={round.topic}
              placeholder="Resolved: …"
              onChange={(e) => {
                const topic = e.target.value
                update((r) => ({ ...r, topic, topicSource: "" }))
              }}
            />
            <div className="f2-print-text print-only">{round.topic}</div>
            {round.topicSource ? <p className="f2-small">🌼 {round.topicSource}</p> : null}
            <div className="f2-teams">
              <label className="f2-label">
                Pro team
                <input
                  className="f2-input"
                  value={round.proTeam}
                  placeholder="School / debaters"
                  onChange={(e) => {
                    const proTeam = e.target.value
                    update((r) => ({ ...r, proTeam }))
                  }}
                />
              </label>
              <label className="f2-label">
                Con team
                <input
                  className="f2-input"
                  value={round.conTeam}
                  placeholder="School / debaters"
                  onChange={(e) => {
                    const conTeam = e.target.value
                    update((r) => ({ ...r, conTeam }))
                  }}
                />
              </label>
            </div>
          </div>
          <SpeechCoach speech={speech} />
          <TimerCard
            speech={speech}
            onPrev={round.speechIndex > 0 ? () => goToSpeech(round.speechIndex - 1) : undefined}
            onNext={round.speechIndex < order.length - 1 ? () => goToSpeech(round.speechIndex + 1) : undefined}
          />
        </div>
        <ol className="f2-steps no-print" aria-label="Speeches in this round">
          {order.map((s, i) => (
            <li key={s.id}>
              <button
                type="button"
                className={`f2-step${i === round.speechIndex ? " is-current" : ""}${i < round.speechIndex ? " is-done" : ""}${s.side ? ` f2-${s.side}` : ""}`}
                aria-current={i === round.speechIndex ? "step" : undefined}
                onClick={() => goToSpeech(i)}
              >
                {s.label}
              </button>
            </li>
          ))}
        </ol>
      </section>

      <section className="f2-card" aria-labelledby="f2-flow">
        <h2 id="f2-flow">2 · Your flow</h2>
        <div className="f2-flow-controls no-print">
          <label className="f2-check">
            <input
              type="checkbox"
              checked={round.focus}
              onChange={(e) => {
                const focus = e.target.checked
                update((r) => {
                  const target = sheetForSpeech(currentSpeech(r))
                  return { ...r, focus, view: focus && target ? target : r.view }
                })
              }}
            />
            Focus mode <span className="f2-small">follows the speech, dims the rest</span>
          </label>
          <div className="f2-tabs" role="tablist" aria-label="Which sheet">
            {(["pro", "con", "both"] as const).map((v) => (
              <button
                key={v}
                type="button"
                role="tab"
                aria-selected={round.view === v}
                className={`f2-tab${round.view === v ? " is-on" : ""}`}
                onClick={() => update((r) => ({ ...r, view: v }))}
              >
                {v === "both" ? "Both sheets" : `${sideName(v)} sheet`}
                <span className="f2-small">{v === "both" ? "Pro case above Con case" : `${sideName(v)}'s arguments`}</span>
              </button>
            ))}
          </div>
          <div className="f2-segment" role="radiogroup" aria-label="Who speaks first">
            {(["pro", "con"] as const).map((side) => (
              <button
                key={side}
                type="button"
                role="radio"
                aria-checked={round.firstSide === side}
                className={round.firstSide === side ? "is-on" : ""}
                onClick={() =>
                  update((r) => {
                    if (r.firstSide === side) return r
                    // Stay on the same speech when the order flips.
                    const id = currentSpeech(r).id
                    const flipped = speakingOrder(side)
                    const same = flipped.findIndex((s) => s.id === id)
                    return { ...r, firstSide: side, speechIndex: same >= 0 ? same : r.speechIndex }
                  })
                }
              >
                {sideName(side)} speaks 1st
              </button>
            ))}
          </div>
        </div>
        <p className="f2-legend">
          Each row, read left to right, is one argument's story.
          <span className="f2-chip">💤 dropped: nobody answered it</span>
          <span className="f2-chip">➜ extended: carried forward</span>
          <span className="f2-chip">⭐ deciding argument</span>
        </p>
        {(["pro", "con"] as const)
          .filter((side) => round.view === "both" || round.view === side)
          .map((side) => (
            <FlowSheet key={side} side={side} round={round} speech={speech} update={update} />
          ))}
        <div className="print-only">
          {(["pro", "con"] as const)
            .filter((side) => !(round.view === "both" || round.view === side))
            .map((side) => (
              <FlowSheet key={side} side={side} round={round} speech={speech} update={update} />
            ))}
        </div>
        <label className="f2-label f2-notes-label" htmlFor="f2-notes">
          Notes <span className="f2-small">optional: admissions from crossfire</span>
        </label>
        <textarea
          id="f2-notes"
          className="f2-input f2-notes"
          rows={3}
          value={round.notes}
          placeholder={'e.g. "Con admitted the jobs are temporary"'}
          onChange={(e) => {
            const notes = e.target.value
            update((r) => ({ ...r, notes }))
          }}
        />
        <div className="f2-print-text print-only">{round.notes}</div>
      </section>

      <DecisionSection round={round} update={update} orKey={orKey} openConnect={() => setOrPanel(true)} />

      <footer className="f2-footer">
        The round you're writing stays in this browser. It leaves your device only if you press Save round while signed
        in, which keeps a copy in your Debate AI account, or ask for AI feedback, which sends the flow to OpenRouter on
        your own account.
      </footer>
    </div>
  )
}

function SpeechCoach({ speech }: { speech: Speech }) {
  const tips = coachingFor(speech)
  return (
    <aside className={`f2-coach${speech.side ? ` f2-${speech.side}` : ""}`} aria-live="polite">
      <h3>
        {speech.label} <span className="f2-small">· {speech.minutes} min</span>
      </h3>
      <p>{tips.intro}</p>
      <ul>
        <li>
          <strong>Listen for:</strong> {tips.listen}
        </li>
        <li>
          <strong>Write:</strong> {tips.write}
        </li>
        <li>
          <strong>Careful:</strong> {tips.avoid}
        </li>
      </ul>
    </aside>
  )
}

function TimerCard({ speech, onPrev, onNext }: { speech: Speech; onPrev?: () => void; onNext?: () => void }) {
  const total = speech.minutes * 60
  const timer = useCountdown(total, playChime)
  const pro = useCountdown(PREP_SECONDS, playChime)
  const con = useCountdown(PREP_SECONDS, playChime)
  const { reset } = timer
  useEffect(() => {
    reset(total)
  }, [speech.id, total, reset])

  return (
    <div className="f2-timer no-print">
      <div className="f2-timer-main">
        <span className="f2-timer-label">{speech.label}</span>
        <span className={`f2-timer-digits${timer.remaining <= 0 ? " is-up" : ""}`} role="timer" aria-live="off">
          {timer.remaining <= 0 ? "Time!" : formatClock(timer.remaining)}
        </span>
      </div>
      <div className="f2-row">
        <button type="button" className="f2-btn f2-btn-strong" onClick={timer.toggle} disabled={timer.remaining <= 0}>
          {timer.running ? "⏸ Pause" : "▶ Start"}
        </button>
        <button type="button" className="f2-btn" onClick={() => timer.reset()}>
          ↺ Reset
        </button>
      </div>
      <p className="f2-timer-sub">Prep left (3 min each)</p>
      <div className="f2-row">
        {([
          ["pro", pro],
          ["con", con],
        ] as const).map(([side, prep]) => (
          <span key={side} className="f2-prep">
            <button type="button" className={`f2-btn f2-prep-btn f2-${side}`} onClick={prep.toggle} disabled={prep.remaining <= 0}>
              {sideName(side)} · {formatClock(prep.remaining)} {prep.running ? "⏸" : "▶"}
            </button>
            <button type="button" className="f2-icon-btn" aria-label={`Reset ${sideName(side)} prep`} onClick={() => prep.reset()}>
              ↺
            </button>
          </span>
        ))}
      </div>
      <div className="f2-row f2-row-split">
        <button type="button" className="f2-btn" onClick={onPrev} disabled={!onPrev}>
          ← Previous
        </button>
        <button type="button" className="f2-btn f2-btn-strong" onClick={onNext} disabled={!onNext}>
          Next speech →
        </button>
      </div>
    </div>
  )
}

interface SheetProps {
  side: Side
  round: RoundState
  speech: Speech
  update: (fn: (r: RoundState) => RoundState) => void
}

function FlowSheet({ side, round, speech, update }: SheetProps) {
  const columns = sheetColumns(side, round.firstSide)
  const rows = round.sheets[side]
  const focusColumn = round.focus && columns.some((c) => c.id === speech.id) ? speech.id : null
  const setCell = (rowId: string, speechId: string, patch: Partial<FlowCell>) =>
    update((r) => updateCell(r, side, rowId, speechId, patch))

  return (
    <div className={`f2-sheet f2-sheet-${side}`}>
      <h3 className="f2-sheet-title">
        {sideName(side)} case
        <span className="f2-small"> · {side === "pro" ? round.proTeam || "Pro" : round.conTeam || "Con"}'s arguments</span>
      </h3>
      <div className="f2-grid-scroll">
        <table className="f2-grid">
          <thead>
            <tr>
              {columns.map((c) => (
                <th
                  key={c.id}
                  scope="col"
                  className={`${c.side ? `f2-${c.side}` : ""}${c.id === speech.id ? " is-current" : ""}${focusColumn && c.id !== focusColumn ? " is-dim" : ""}`}
                >
                  {c.id === speech.id ? <span className="f2-here">✏️ now</span> : null}
                  {c.label}
                  <span className="f2-small">{c.minutes} min</span>
                </th>
              ))}
              <th className="no-print" aria-label="Remove row" />
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={row.id}>
                {columns.map((c) => {
                  const cell = cellAt(row, c.id)
                  const dim = focusColumn && c.id !== focusColumn
                  return (
                    <td
                      key={c.id}
                      className={`f2-cell${c.side ? ` f2-${c.side}` : ""}${dim ? " is-dim" : ""}${c.id === speech.id ? " is-current" : ""}${cell.dropped ? " is-dropped" : ""}${cell.starred ? " is-starred" : ""}`}
                    >
                      <div className="f2-cell-top">
                        <span className="f2-rownum" aria-hidden>
                          {index + 1}
                        </span>
                        <textarea
                          className="f2-cell-text"
                          aria-label={`${sideName(side)} argument ${index + 1}, ${c.label}`}
                          value={cell.text}
                          rows={2}
                          placeholder={index === 0 ? cellPlaceholder(c, side) : ""}
                          onChange={(e) => setCell(row.id, c.id, { text: e.target.value })}
                        />
                      </div>
                      <div className="f2-print-text print-only">{cell.text}</div>
                      <div className="f2-marks">
                        <MarkButton on={cell.dropped} label="Dropped" icon="💤" onClick={() => setCell(row.id, c.id, { dropped: !cell.dropped })} />
                        <MarkButton on={cell.extended} label="Extended" icon="➜" onClick={() => setCell(row.id, c.id, { extended: !cell.extended })} />
                        <MarkButton on={cell.starred} label="Deciding" icon="⭐" onClick={() => setCell(row.id, c.id, { starred: !cell.starred })} />
                        {cell.text || cell.dropped || cell.extended || cell.starred ? (
                          <button
                            type="button"
                            className="f2-mark f2-clear no-print"
                            aria-label="Clear this box"
                            title="Clear this box"
                            onClick={() => setCell(row.id, c.id, { text: "", dropped: false, extended: false, starred: false })}
                          >
                            ✕
                          </button>
                        ) : null}
                      </div>
                    </td>
                  )
                })}
                <td className="no-print f2-remove-cell">
                  <button
                    type="button"
                    className="f2-icon-btn f2-remove"
                    aria-label={`Remove ${sideName(side)} argument ${index + 1}`}
                    title="Remove this row"
                    onClick={() => {
                      const filled = columns.some((c) => cellAt(row, c.id).text.trim())
                      if (filled && !window.confirm("Remove this argument row and everything written in it?")) return
                      update((r) => removeRow(r, side, row.id))
                    }}
                  >
                    −
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button type="button" className="f2-btn no-print f2-add-row" onClick={() => update((r) => addRow(r, side))}>
        ＋ Add a {sideName(side)} argument
      </button>
      <p className="f2-small no-print">Start a new row whenever {sideName(side)} says "our next contention…".</p>
    </div>
  )
}

function MarkButton({ on, label, icon, onClick }: { on: boolean; label: string; icon: string; onClick: () => void }) {
  return (
    <button
      type="button"
      className={`f2-mark${on ? " is-on" : " no-print"}`}
      aria-pressed={on}
      aria-label={label}
      title={label}
      onClick={onClick}
    >
      {icon}
    </button>
  )
}

function DecisionSection({
  round,
  update,
  orKey,
  openConnect,
}: {
  round: RoundState
  update: (fn: (r: RoundState) => RoundState) => void
  orKey: string | null
  openConnect: () => void
}) {
  const hints = useMemo(() => findHints(round), [round])
  const [copyStatus, setCopyStatus] = useState("")
  const [ai, setAi] = useState<{ state: "idle" | "busy" | "done" | "error"; text: string }>({ state: "idle", text: "" })
  const abort = useRef<AbortController | null>(null)
  useEffect(() => () => abort.current?.abort(), [])

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(decisionSummary(round))
      setCopyStatus("Copied!")
    } catch {
      setCopyStatus("Your browser blocked copying. Select the text and copy it by hand.")
    }
    setTimeout(() => setCopyStatus(""), 4000)
  }

  const summarize = async () => {
    if (!orKey) return openConnect()
    abort.current?.abort()
    const controller = new AbortController()
    abort.current = controller
    setAi({ state: "busy", text: "" })
    try {
      const text = await requestSummary(orKey, summaryPrompt(flowAsText(round), round.topic, decisionSummary(round)), {
        signal: controller.signal,
      })
      setAi({ state: "done", text })
    } catch (err) {
      if (controller.signal.aborted) return
      setAi({ state: "error", text: err instanceof Error ? err.message : "The AI summary failed. Try again." })
    }
  }

  return (
    <section className="f2-card" aria-labelledby="f2-decision">
      <h2 id="f2-decision">3 · Your decision</h2>
      <p>
        <strong>You don't need a perfect flow.</strong> Ask yourself three things:
      </p>
      <ol className="f2-questions">
        <li>
          Which arguments did the other team <strong>never answer</strong> (💤)?
        </li>
        <li>
          Which arguments did each team <strong>carry forward</strong> (➜) into Summary and Final Focus?
        </li>
        <li>
          In Final Focus, who <strong>weighed</strong> better: whose impact is bigger, sooner, or more likely?
        </li>
      </ol>
      <div className="f2-hints" role="status">
        {hints.length === 0 ? (
          <p>✨ Nothing unanswered spotted yet. Look for empty boxes next to each team's arguments.</p>
        ) : (
          <ul>
            {hints.map((h) => (
              <li key={`${h.rowId}-${h.kind}`} className={`f2-${h.sheet}`}>
                {h.message}
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="f2-vote" role="radiogroup" aria-label="I vote for">
        <span className="f2-label">I vote for:</span>
        {(["pro", "con"] as const).map((side) => (
          <button
            key={side}
            type="button"
            role="radio"
            aria-checked={round.vote === side}
            className={`f2-vote-btn f2-${side}${round.vote === side ? " is-on" : ""}`}
            onClick={() => update((r) => ({ ...r, vote: r.vote === side ? null : side }))}
          >
            {sideName(side)}
            {(side === "pro" ? round.proTeam : round.conTeam).trim() ? (
              <span className="f2-small"> · {(side === "pro" ? round.proTeam : round.conTeam).trim()}</span>
            ) : null}
          </button>
        ))}
      </div>
      <label className="f2-label" htmlFor="f2-rfd">
        Reason for decision <span className="f2-small">plain words help the debaters learn</span>
      </label>
      <textarea
        id="f2-rfd"
        className="f2-input f2-rfd"
        rows={4}
        value={round.rfd}
        placeholder={`"I voted ${round.vote ? sideName(round.vote) : "___"} because ${round.vote ? sideName(otherSide(round.vote)) : "___"} never answered…"`}
        onChange={(e) => {
          const rfd = e.target.value
          update((r) => ({ ...r, rfd }))
        }}
      />
      <div className="f2-print-text print-only">{round.rfd}</div>
      <div className="f2-row no-print">
        <button type="button" className="f2-btn" onClick={copy}>
          📋 Copy decision
        </button>
        <button type="button" className="f2-btn" onClick={() => window.print()}>
          🖨️ Print flow + ballot
        </button>
        <button type="button" className="f2-btn" onClick={summarize} disabled={ai.state === "busy"}>
          {ai.state === "busy" ? "Writing…" : "✨ AI feedback for this round"}
        </button>
        {copyStatus ? (
          <span className="f2-small" role="status">
            {copyStatus}
          </span>
        ) : null}
      </div>
      {!orKey ? (
        <p className="f2-small no-print">AI feedback needs your own OpenRouter connection (top of the page). It uses the free model.</p>
      ) : null}
      {ai.state === "done" ? <div className="f2-ai">{ai.text}</div> : null}
      {ai.state === "error" ? (
        <p className="f2-ai f2-ai-error" role="alert">
          {ai.text}
        </p>
      ) : null}
    </section>
  )
}

function OpenRouterPanel({
  orKey,
  setOrKey,
  status,
  setStatus,
}: {
  orKey: string | null
  setOrKey: (key: string | null) => void
  status: string
  setStatus: (status: string) => void
}) {
  const [pasted, setPasted] = useState("")

  const signIn = async () => {
    try {
      const verifier = createVerifier()
      window.sessionStorage.setItem(PKCE_VERIFIER_STORAGE, verifier)
      const callback = `${window.location.origin}${window.location.pathname}`
      window.location.assign(authorizeUrl(callback, await challengeFor(verifier)))
    } catch {
      setStatus("This browser can't start the OpenRouter sign-in. Paste a key instead.")
    }
  }

  const savePasted = () => {
    const key = pasted.trim()
    if (!key) return
    writeStorage(OPENROUTER_KEY_STORAGE, key)
    setOrKey(key)
    setPasted("")
    setStatus("Key saved in this browser.")
  }

  return (
    <div className="f2-or no-print">
      {orKey ? (
        <p>
          Connected. Your key stays in this browser.{" "}
          <button
            type="button"
            className="f2-link"
            onClick={() => {
              writeStorage(OPENROUTER_KEY_STORAGE, null)
              setOrKey(null)
              setStatus("Disconnected from OpenRouter.")
            }}
          >
            Disconnect
          </button>
        </p>
      ) : (
        <>
          <p>AI feedback is optional. It runs on your own OpenRouter account, using the free model.</p>
          <div className="f2-row">
            <button type="button" className="f2-btn f2-btn-strong" onClick={signIn}>
              Sign in with OpenRouter
            </button>
            <span className="f2-small">or</span>
            <input
              className="f2-input f2-key"
              type="password"
              autoComplete="off"
              placeholder="paste an sk-or-… key"
              aria-label="OpenRouter key"
              value={pasted}
              onChange={(e) => setPasted(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") savePasted()
              }}
            />
            <button type="button" className="f2-btn" onClick={savePasted} disabled={!pasted.trim()}>
              Save key
            </button>
          </div>
        </>
      )}
      {status ? (
        <p className="f2-small" role="status">
          {status}
        </p>
      ) : null}
    </div>
  )
}

export default Flow2App
