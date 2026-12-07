/**
 * @fileoverview Word-Count-Only Speech Format submission panel — the "(a) a
 * submission UI in `debate-round`/`reason-editor` that calls
 * `getWordCountStatus` while a debater types and reads/writes through the
 * persistence store" follow-up named under idea #2 ("Word-Count-Only Speech
 * Format") in TODO.md's Product Feature Ideas list.
 *
 * Lets a user pick a round ID and `debate-timer` word-count style, type (or
 * dictate, via a per-speech "🎤 Record" button reusing the existing
 * `round/microphone-transcription.ts`/`hooks/useMicrophoneTranscription.ts`
 * Web Speech API wiring) each speech's text against a live
 * `getWordCountStatus` readout, and save the round through the
 * already-persisted `state/wordCountRounds.ts` (`saveWordCountRound`,
 * `deleteWordCountRound`). Also lists every persisted round via
 * `buildWordCountRoundsPanelView`, with each speech's status recomputed via
 * `getWordCountRoundStatuses`. No new word-count logic is introduced here.
 *
 * Each speech's limit is resolved through `useWordLimitPresets` (TODO.md
 * idea #2's "per-style word-limit preset manager" follow-up, managed from
 * `WordLimitPresetsPanel`, mounted in a collapsible "Manage word limit
 * presets" section on this same page,
 * `apps/debate-ai.com/app/word-count/page.tsx`) before falling back to the
 * authored `wordCountStyles` entry, so a signed-in user's custom overrides
 * apply here the same way they do in the live in-round meter.
 *
 * A "Word-count trend" section below the persisted-round list renders every
 * dated submission (across every round) as a chronological bar list via
 * `buildWordCountTrendData` — TODO.md idea #2's "a trend view showing a
 * debater's word-count-vs-limit history across past submissions" follow-up
 * — with an optional per-speech-name filter once more than one speech name
 * has history.
 *
 * A `?round=` query param (`buildWordCountRoundOpenHref`) names one saved
 * round — the link Settings → Saved to your account puts on each word-count
 * round. That round is outlined, marked `aria-current` and scrolled into view
 * once it renders (possibly after the account merge adopts it); while no round
 * on this device has that id, a short note says so.
 *
 * Deleting asks first (`buildWordCountRoundDeleteConfirm` /
 * `buildWordCountClearAllConfirm`; signed in, the prompt says the account copy
 * goes too). When the account refuses a delete, an alert names the rounds
 * your other devices still have, with Try again and Dismiss.
 *
 * @module panels/WordCountRoundsPanel
 */

"use client"

import { useMemo, useRef, useState } from "react"
import { Badge } from "@debate-ai/round/src/ui/primitives/badge"
import { Button } from "@debate-ai/round/src/ui/primitives/button"
import { Input } from "@debate-ai/round/src/ui/primitives/input"
import { Label } from "@debate-ai/round/src/ui/primitives/label"
import { Textarea } from "@debate-ai/round/src/ui/primitives/textarea"
import {
  EmptyState,
  MeterBar,
  PanelRow,
  PanelSection,
  PanelShell,
} from "@debate-ai/round/src/ui/panels/panel-shell"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@debate-ai/round/src/ui/primitives/select"
import {
  wordCountStyleMap,
  wordCountStyleNames,
  wordCountStyles,
  getWordCountStatus,
  type WordCountStyleKey,
} from "@debate-ai/timer/src/formats/word-count-format"
import { buildWordCountTrendData, getWordCountRoundStatuses } from "@debate-ai/round/src/state/wordCountRounds"
import { findPresetWordLimit } from "@debate-ai/round/src/state/wordLimitPresets"
import { appendDictatedSegment } from "../round/microphone-transcription"
import { useMicrophoneTranscription } from "../hooks/useMicrophoneTranscription"
import { useWordLimitPresets } from "@debate-ai/round/src/hooks/useWordLimitPresets"
import { useWordCountRounds } from "../hooks/useWordCountRounds"
import { useLinkedItem } from "../hooks/useLinkedItem"
import {
  WORD_COUNT_ROUND_LINK_PARAM,
  buildWordCountClearAllConfirm,
  buildWordCountRoundDeleteConfirm,
} from "../state/savedWordCountRounds"
import { FallacyHints } from "@debate-ai/speech-writer/src/ui/FallacyHints"
import { FallacyFrequencySummary } from "@debate-ai/speech-writer/src/ui/FallacyFrequencySummary"
import type { FallacyFrequencySpeech } from "@debate-ai/speech-writer/src/analysis/fallacy-frequency"
import type { WordCountRoundRecord } from "@debate-ai/round/src/state/wordCountRounds"

const STYLE_LABELS: Record<WordCountStyleKey, string> = wordCountStyleMap.reduce(
  (labels, key, index) => ({ ...labels, [key]: wordCountStyleNames[index] }),
  {} as Record<WordCountStyleKey, string>,
)

type SpeechDraft = { speaker: string; text: string }

function emptyDrafts(styleKey: WordCountStyleKey): Record<string, SpeechDraft> {
  const style = wordCountStyles[styleKey]
  return Object.fromEntries(
    style.speeches.map((speech) => [speech.name, { speaker: speech.speaker ?? "", text: "" }]),
  )
}

/** Every saved speech, labelled "Round <id> · <speech>", for the fallacy-frequency summary. */
export function wordCountRoundSpeeches(rounds: readonly WordCountRoundRecord[]): FallacyFrequencySpeech[] {
  return rounds.flatMap((round) =>
    round.submittedSpeeches.map((speech) => ({ label: `Round ${round.roundId} · ${speech.name}`, text: speech.text })),
  )
}

/**
 * Renders the Word-Count-Only Speech Format panel: a form to type and save a
 * round's word-count-limited speeches, with a live per-speech word-count
 * readout, plus every persisted round below with its computed statuses and a
 * "Clear" action.
 *
 * Reads localStorage on mount only (client-side), so it renders a loading
 * state during SSR/hydration rather than throwing.
 */
export function WordCountRoundsPanel() {
  const { presets } = useWordLimitPresets()
  const {
    rounds,
    settled,
    synced,
    syncNotice,
    dismissSyncNotice,
    saveRound,
    deleteRound,
    clearAllRounds,
    accountDeleteError,
    retryAccountDeletes,
    dismissAccountDeleteError,
  } = useWordCountRounds()
  const [roundId, setRoundId] = useState("")
  const [styleKey, setStyleKey] = useState<WordCountStyleKey>(wordCountStyleMap[0])
  const [drafts, setDrafts] = useState<Record<string, SpeechDraft>>(emptyDrafts(wordCountStyleMap[0]))
  const [error, setError] = useState<string | null>(null)
  const [trendSpeechFilter, setTrendSpeechFilter] = useState("all")
  // Memoised on `rounds` so typing in a draft doesn't re-scan every saved speech.
  const savedSpeeches = useMemo(() => wordCountRoundSpeeches(rounds ?? []), [rounds])
  const linked = useLinkedItem<HTMLDivElement>(
    WORD_COUNT_ROUND_LINK_PARAM,
    rounds === null ? null : rounds.map((round) => round.roundId),
    settled,
  )

  // Which speech's textarea the microphone is currently dictating into, if any.
  const [dictatingSpeech, setDictatingSpeech] = useState<string | null>(null)
  const dictatingSpeechRef = useRef<string | null>(null)
  dictatingSpeechRef.current = dictatingSpeech

  const dictation = useMicrophoneTranscription({
    onSegment: (segment) => {
      const target = dictatingSpeechRef.current
      if (!target) return
      setDrafts((prev) => ({
        ...prev,
        [target]: { ...prev[target], text: appendDictatedSegment(prev[target]?.text ?? "", segment) },
      }))
    },
  })

  const handleStyleChange = (value: string) => {
    const key = value as WordCountStyleKey
    setStyleKey(key)
    setDrafts(emptyDrafts(key))
    if (dictation.isListening) dictation.stop()
    setDictatingSpeech(null)
  }

  const toggleDictation = (speechName: string) => {
    if (dictation.isListening && dictatingSpeech === speechName) {
      dictation.stop()
      return
    }
    setDictatingSpeech(speechName)
    dictation.start()
  }

  const updateDraft = (name: string, field: keyof SpeechDraft, value: string) => {
    setDrafts((prev) => ({ ...prev, [name]: { ...prev[name], [field]: value } }))
  }

  const handleSave = () => {
    const trimmedRoundId = roundId.trim()
    if (!trimmedRoundId) {
      setError("Round ID is required.")
      return
    }

    const submittedSpeeches = wordCountStyles[styleKey].speeches
      .map((speech) => ({ name: speech.name, ...drafts[speech.name] }))
      .filter((submission) => submission.text.trim().length > 0)

    saveRound({ roundId: trimmedRoundId, styleKey, submittedSpeeches })
    setError(null)
    setRoundId("")
    setDrafts(emptyDrafts(styleKey))
    if (dictation.isListening) dictation.stop()
    setDictatingSpeech(null)
  }

  const handleClear = (id: string) => {
    if (!window.confirm(buildWordCountRoundDeleteConfirm(id, synced))) return
    deleteRound(id)
  }

  const handleClearAll = () => {
    if (!rounds || rounds.length === 0) return
    if (!window.confirm(buildWordCountClearAllConfirm(rounds.length, synced))) return
    clearAllRounds()
  }

  if (rounds === null) {
    return <div className="p-6 text-sm text-muted-foreground">Loading word-count rounds…</div>
  }

  const style = wordCountStyles[styleKey]
  const trendPoints = buildWordCountTrendData(presets)
  const trendSpeechNames = Array.from(new Set(trendPoints.map((point) => point.name))).sort()
  const filteredTrendPoints =
    trendSpeechFilter === "all" ? trendPoints : trendPoints.filter((point) => point.name === trendSpeechFilter)

  return (
    <PanelShell
      title="Word-Count-Only Speech Format"
      description="Practice speeches bounded by a maximum word count instead of a time limit."
    >
      <p className="-mt-3 text-xs text-muted-foreground" data-testid="word-count-save-location">
        {synced
          ? "Saved rounds are stored in your account and show up on your other devices."
          : "Saved rounds stay in this browser. Sign in to keep them in your account."}
      </p>
      {syncNotice && (
        <div
          role="status"
          className="flex items-center justify-between gap-2 rounded-md border border-border bg-muted/40 px-3 py-2 text-xs"
        >
          <span>{syncNotice}</span>
          <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={dismissSyncNotice}>
            Dismiss
          </Button>
        </div>
      )}
      {presets.length > 0 && (
        <p className="-mt-3 text-xs text-muted-foreground">
          {presets.length} custom word limit{presets.length === 1 ? "" : "s"} applied — manage them in the
          "Manage word limit presets" section below.
        </p>
      )}
      <div className="rounded-lg border border-border p-4 space-y-4">
        <div className="flex flex-wrap gap-4">
          <div className="space-y-1.5">
            <Label htmlFor="word-count-round-id">Round ID</Label>
            <Input
              id="word-count-round-id"
              value={roundId}
              onChange={(e) => setRoundId(e.target.value)}
              placeholder="round-1"
              className="max-w-xs"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="word-count-style">Style</Label>
            <Select value={styleKey} onValueChange={handleStyleChange}>
              <SelectTrigger id="word-count-style" className="w-64">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {wordCountStyleMap.map((key) => (
                  <SelectItem key={key} value={key}>
                    {STYLE_LABELS[key]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="space-y-3">
          {style.speeches.map((speech) => {
            const draft = drafts[speech.name] ?? { speaker: "", text: "" }
            const wordLimit = findPresetWordLimit(presets, speech.name) ?? speech.wordLimit
            const status = getWordCountStatus(draft.text, wordLimit)
            const isDictatingThis = dictation.isListening && dictatingSpeech === speech.name
            return (
              <div key={speech.name} className="rounded-md border border-border p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Badge variant="outline">{speech.name}</Badge>
                    <Input
                      value={draft.speaker}
                      onChange={(e) => updateDraft(speech.name, "speaker", e.target.value)}
                      placeholder="Speaker"
                      className="h-7 w-32 text-xs"
                    />
                  </div>
                  <Badge variant={status.overLimit ? "destructive" : "secondary"}>
                    {status.count} / {wordLimit} words
                    {status.overLimit
                      ? ` (${Math.abs(status.remaining)} over)`
                      : ` (${status.remaining} left)`}
                  </Badge>
                </div>
                <Textarea
                  value={draft.text}
                  onChange={(e) => updateDraft(speech.name, "text", e.target.value)}
                  placeholder={`Type the ${speech.name} speech, or click Record to dictate it…`}
                  className="min-h-24"
                />
                <FallacyHints text={draft.text} />
                {dictation.isSupported ? (
                  <Button
                    type="button"
                    size="sm"
                    variant={isDictatingThis ? "destructive" : "outline"}
                    disabled={dictation.isListening && !isDictatingThis}
                    onClick={() => toggleDictation(speech.name)}
                  >
                    {isDictatingThis ? "Stop recording" : "🎤 Record"}
                  </Button>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    Microphone dictation isn't supported in this browser.
                  </p>
                )}
                {isDictatingThis && (
                  <p className="text-xs text-muted-foreground">Listening… speak now.</p>
                )}
                {dictatingSpeech === speech.name && dictation.error && (
                  <p className="text-sm text-destructive">{dictation.error}</p>
                )}
              </div>
            )
          })}
        </div>

        {error && <p className="text-sm text-destructive">{error}</p>}

        <Button onClick={handleSave}>Save round</Button>
      </div>

      {accountDeleteError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-xs text-destructive"
        >
          <span>{accountDeleteError}</span>
          <span className="flex gap-1">
            <Button size="sm" variant="outline" className="h-6 px-2 text-xs" onClick={retryAccountDeletes}>
              Try again
            </Button>
            <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={dismissAccountDeleteError}>
              Dismiss
            </Button>
          </span>
        </div>
      )}

      {(linked.pending || linked.missing) && (
        <p
          role="status"
          className="rounded-md border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground"
        >
          {linked.pending
            ? "Looking for the linked word-count round in your account…"
            : synced
              ? "The linked word-count round isn't on this device or in your account. It may have been cleared."
              : "The linked word-count round isn't on this device, and your account couldn't be checked (signed out or offline)."}
        </p>
      )}

      {rounds.length === 0 ? (
        <EmptyState title="No word-count rounds yet." message="Save one above to see it here." />
      ) : (
        <PanelSection
          title={`Round history · ${rounds.length}`}
          actions={
            <Button size="sm" variant="ghost" onClick={handleClearAll}>
              Delete all history
            </Button>
          }
        >
          {rounds.map((round) => {
            const statuses = getWordCountRoundStatuses(round.roundId, presets)
            const isLinked = round.roundId === linked.linkedId
            return (
              <div
                key={round.roundId}
                ref={isLinked ? linked.ref : undefined}
                data-linked={isLinked || undefined}
                aria-current={isLinked ? "true" : undefined}
                className={`rounded-lg border p-4 ${isLinked ? "border-primary ring-2 ring-primary/30" : "border-border"}`}
              >
                <div className="mb-3 flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-foreground">
                    Round {round.roundId}{" "}
                    <span className="font-normal text-muted-foreground">
                      ({STYLE_LABELS[round.styleKey]})
                    </span>
                  </h2>
                  <Button
                    size="sm"
                    variant="ghost"
                    title={`Delete round ${round.roundId}`}
                    onClick={() => handleClear(round.roundId)}
                  >
                    Clear
                  </Button>
                </div>
                {statuses.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No speeches submitted yet.</p>
                ) : (
                  <div className="space-y-1.5">
                    {statuses.map((entry) => (
                      <PanelRow
                        key={entry.name}
                        title={
                          <>
                            {entry.name}{" "}
                            <span className="text-muted-foreground font-normal">({entry.speaker})</span>
                          </>
                        }
                        trailing={
                          <Badge variant={entry.status.overLimit ? "destructive" : "secondary"}>
                            {entry.status.count} words
                            {entry.status.overLimit ? ` (${Math.abs(entry.status.remaining)} over)` : ""}
                          </Badge>
                        }
                      />
                    ))}
                  </div>
                )}
              </div>
            )
          })}
        </PanelSection>
      )}

      <PanelSection
        title="Fallacy hints across your rounds"
        description="Counted from every saved speech above. Delete a round and it drops out."
        className="rounded-lg border border-border p-4 space-y-3"
      >
        <FallacyFrequencySummary
          speeches={savedSpeeches}
          emptyMessage="No saved speeches yet — save a round above to see how often the fallacy hints fire."
        />
      </PanelSection>

      <PanelSection
        title="Word-count trend"
        className="rounded-lg border border-border p-4 space-y-3"
        actions={
          trendSpeechNames.length > 1 && (
            <Select value={trendSpeechFilter} onValueChange={setTrendSpeechFilter}>
              <SelectTrigger className="h-8 w-40 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All speeches</SelectItem>
                {trendSpeechNames.map((name) => (
                  <SelectItem key={name} value={name}>
                    {name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )
        }
      >
        {filteredTrendPoints.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No dated submissions yet — save a round above to start tracking your history.
          </p>
        ) : (
          <div className="space-y-2">
            {filteredTrendPoints.map((point, index) => (
              <MeterBar
                key={`${point.roundId}-${point.name}-${index}`}
                value={point.count}
                max={point.wordLimit}
                tone={point.overLimit ? "critical" : "info"}
                label={`${new Date(point.createdAt).toLocaleDateString()} — Round ${point.roundId} (${point.name})`}
                caption={`${point.count} / ${point.wordLimit}`}
              />
            ))}
          </div>
        )}
      </PanelSection>
    </PanelShell>
  )
}
