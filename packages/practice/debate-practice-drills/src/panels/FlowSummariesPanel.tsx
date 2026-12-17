/**
 * @fileoverview Speech Transcript Summaries panel — the UI follow-up named
 * "(b) a summary/cross-ex panel UI in @debate-ai/round that renders
 * buildFlowSummaryText/suggestCrossExamQuestions/suggestExtensionIdeas ...
 * and reads/writes through the persistence store" under idea #6 ("Speech
 * Transcript Summaries and Answers") in TODO.md.
 *
 * Reads every persisted flow summary via `state/flowSummaries.ts`'s
 * `buildFlowSummariesPanelView` (a stable-order sort of `listFlowSummaries`)
 * and renders each round's per-argument summary text alongside suggested
 * cross-examination questions and extension ideas for anything still
 * unanswered, with a "Clear" action that calls the already-persisted
 * `deleteFlowSummary` — no new summary-derivation logic is introduced here.
 *
 * Also renders a "Generate from raw speech text" form for the same idea's
 * follow-up (a): a round ID plus one or more speech-label/pasted-transcript
 * entries are sent to `round/transcript-extraction-client.ts`'s
 * `requestTranscriptExtraction`, and the AI-extracted claim/warrant/impact/
 * evidence arguments are appended to that round's saved flow summary via
 * `round/transcript-extraction-ai.ts`'s `buildFlowRowSummariesFromExtraction`,
 * so an extracted argument renders exactly like one derived from a manually
 * flowed grid.
 *
 * Also subscribes to the browser's `storage` event via
 * `state/live-update.ts`'s `isFlowSummariesPanelLiveUpdateStorageEvent` —
 * closing the "every other localStorage-backed panel in this repo still has
 * no cross-tab live-update mechanism" Known gap noted in
 * `packages/platform/debate-help-docs/content/docs/features/shared-flow-sync.mdx`, for `FlowSummariesPanel` — so a
 * summary generated, extracted, or cleared in another same-origin tab shows
 * up here without a manual reload.
 *
 * A "🎤 Record" button next to the transcript field closes the "recording"
 * half of follow-up (a) — `hooks/useMicrophoneTranscription.ts` dictates
 * directly into the same field via the browser's own Web Speech API, with
 * no server-side transcription service involved.
 *
 * Closes idea #6's "rank suggested cross-exam questions/extension ideas by
 * strength rather than a flat list" follow-up: unanswered rows are ordered
 * via `flow-transcript-summary.ts`'s `rankUnansweredRowsByStrength` before
 * being handed to `suggestCrossExamQuestions`/`suggestExtensionIdeas`, so
 * both lists render strongest-opportunity first, each item tagged with its
 * rank and (when recorded) the underlying row's `evidenceStatus`.
 *
 * Closes idea #6's "Bulk transcript upload (multiple speeches at once)
 * instead of one at a time" follow-up: the extraction form manages a list of
 * speech/transcript entries (starting with one, extendable via "+ Add
 * another speech") all submitted together under one Round ID.
 * `round/bulk-transcript-extraction.ts`'s `extractTranscriptsBulk` runs one
 * AI extraction per entry, tracking each entry's outcome independently so a
 * single failed speech doesn't drop the rest, and every successfully
 * extracted row across the whole batch is saved to the round's flow summary
 * in one `saveFlowSummary` call.
 *
 * Closes idea #6's "a one-click 'send to Prep Notes' action for a summary"
 * follow-up: each round card gets a "Send to Prep Notes" action (mirroring
 * `BrainstormBoardPanel`'s "Send to Argument Library" inline-form pattern)
 * that hands the round's rendered summary text off to the caller-supplied
 * `onSendToPrepNotes` prop. This panel has no dependency on
 * `debate-team-collaboration` (where the actual `PrepNote` store lives), so
 * the prop is left for the app/page layer that already depends on both to
 * wire up (mirroring `CoachingProgramRosterAnalyticsWithDrills.tsx`'s own
 * cross-package composition split) — the action is hidden entirely when no
 * handler is supplied.
 *
 * An optional `signedInContributorId` prop (mirroring `PrepRoomPanel`'s
 * identical convention) prefills that "Send to Prep Notes" form's "Your
 * name" field with a real signed-in visitor's derived id — a starting value
 * only; typing over it is always respected afterward. Closes
 * `prep-notes.mdx`'s Known gaps entry noting the field was free-form with
 * no link to a real identity.
 *
 * A `?round=<roundId>` deep link (see `buildFlowSummaryOpenHref`) outlines
 * that round's card, marks it `aria-current`, and scrolls it into view via
 * `hooks/useLinkedItem.ts`. When no summary for that round is on this device
 * a note says so, and the "Generate from raw speech text" form's Round ID
 * starts as the linked id, so the summary can be made right there. Both wait
 * for the shared tool-record sync to pull `flowSummaries`
 * (`useToolRecordPullStatus`): until then the note says it is looking in your
 * account, and afterwards whether the account was checked.
 *
 * @module panels/FlowSummariesPanel
 */

"use client"

import { useEffect, useRef, useState } from "react"
import { Badge } from "@debate-ai/round/src/ui/primitives/badge"
import { Button } from "@debate-ai/round/src/ui/primitives/button"
import { Input } from "@debate-ai/round/src/ui/primitives/input"
import { Label } from "@debate-ai/round/src/ui/primitives/label"
import { Textarea } from "@debate-ai/round/src/ui/primitives/textarea"
import {
  EmptyState,
  PanelSection,
  PanelShell,
  SummaryText,
} from "@debate-ai/round/src/ui/panels/panel-shell"
import {
  buildFlowSummariesPanelView,
  deleteFlowSummary,
  FLOW_SUMMARY_LINK_PARAM,
  getFlowSummary,
  saveFlowSummary,
  type FlowSummaryRecord,
} from "../state/flowSummaries"
import { useLinkedItem } from "../hooks/useLinkedItem"
import { useToolRecordPullStatus } from "../hooks/useToolRecordPullStatus"
import {
  buildFlowSummaryTextFromRows,
  rankUnansweredRowsByStrength,
  suggestCrossExamQuestions,
  suggestExtensionIdeas,
} from "@debate-ai/round/src/flow/flow-transcript-summary"
import { extractTranscriptsBulk, summarizeBulkTranscriptOutcomes } from "../round/bulk-transcript-extraction"
import { requestTranscriptExtraction } from "../round/transcript-extraction-client"
import { appendDictatedSegment } from "../round/microphone-transcription"
import { useMicrophoneTranscription } from "../hooks/useMicrophoneTranscription"
import { isFlowSummariesPanelLiveUpdateStorageEvent } from "../state/live-update"
import { FallacyHints } from "@debate-ai/speech-writer/src/ui/FallacyHints"

/** One speech/transcript entry in the bulk-extraction form, before trimming/validation. */
interface ExtractEntryDraft {
  speech: string
  transcriptText: string
}

const EMPTY_EXTRACT_ENTRY: ExtractEntryDraft = { speech: "", transcriptText: "" }

export interface FlowSummariesPanelProps {
  /**
   * Called with a round's rendered summary text when "Send to Prep Notes"
   * is submitted. Hidden entirely when omitted — see this file's header
   * comment for why this panel doesn't call into `debate-team-collaboration`
   * directly.
   */
  onSendToPrepNotes?: (input: { roundId: string; authorId: string; text: string }) => void
  /**
   * A real signed-in visitor's derived contributor id (see
   * `deriveContributorIdFromSessionIdentity`), used to prefill the "Send to
   * Prep Notes" form's "Your name" field — mirroring `PrepRoomPanel`'s
   * identical `signedInContributorId` convention. This is a starting value
   * only; typing over it is always respected afterward.
   */
  signedInContributorId?: string
}

/**
 * Renders the Speech Transcript Summaries panel: every persisted
 * `FlowSummaryRecord`, one card per round, with a "Clear" action per round.
 *
 * Reads localStorage on mount only (client-side), so it renders an empty
 * state during SSR/hydration rather than throwing.
 */
export function FlowSummariesPanel({ onSendToPrepNotes, signedInContributorId }: FlowSummariesPanelProps = {}) {
  const [records, setRecords] = useState<FlowSummaryRecord[] | null>(null)
  const [extractRoundId, setExtractRoundId] = useState("")
  const [extractEntries, setExtractEntries] = useState<ExtractEntryDraft[]>([{ ...EMPTY_EXTRACT_ENTRY }])
  const [dictationTargetIndex, setDictationTargetIndex] = useState(0)
  const [extractLoading, setExtractLoading] = useState(false)
  const [extractError, setExtractError] = useState<string | null>(null)
  const [extractStatus, setExtractStatus] = useState<string | null>(null)
  const [sendFormOpenRoundId, setSendFormOpenRoundId] = useState<string | null>(null)
  const [sendAuthorId, setSendAuthorId] = useState("")
  const [hasEditedSendAuthorId, setHasEditedSendAuthorId] = useState(false)
  const [sentToPrepNotesRoundIds, setSentToPrepNotesRoundIds] = useState<Set<string>>(new Set())
  const pull = useToolRecordPullStatus("flowSummaries")
  const linked = useLinkedItem<HTMLDivElement>(
    FLOW_SUMMARY_LINK_PARAM,
    records === null ? null : records.map((record) => record.roundId),
    pull !== "pending",
  )

  // A link to a round with no summary here starts the extraction form on that
  // round, once; anything typed afterwards is kept.
  const prefilledRoundId = useRef<string | null>(null)
  useEffect(() => {
    if (!linked.missing || !linked.linkedId || prefilledRoundId.current === linked.linkedId) return
    prefilledRoundId.current = linked.linkedId
    const linkedId = linked.linkedId
    setExtractRoundId((current) => (current.trim() ? current : linkedId))
  }, [linked.missing, linked.linkedId])

  useEffect(() => {
    if (!hasEditedSendAuthorId && signedInContributorId) {
      setSendAuthorId(signedInContributorId)
    }
  }, [signedInContributorId, hasEditedSendAuthorId])

  const dictation = useMicrophoneTranscription({
    onSegment: (segment) =>
      setExtractEntries((prev) =>
        prev.map((entry, index) =>
          index === dictationTargetIndex
            ? { ...entry, transcriptText: appendDictatedSegment(entry.transcriptText, segment) }
            : entry,
        ),
      ),
  })

  useEffect(() => {
    setRecords(buildFlowSummariesPanelView())
  }, [])

  const refresh = () => setRecords(buildFlowSummariesPanelView())

  // A `storage` event never fires in the tab that made the write, only in
  // other same-origin tabs — this is the cross-tab signal a mount-only read
  // can't catch on its own.
  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (!isFlowSummariesPanelLiveUpdateStorageEvent(event)) return
      refresh()
    }
    window.addEventListener("storage", handleStorage)
    return () => window.removeEventListener("storage", handleStorage)
  }, [])

  const handleClear = (roundId: string) => {
    deleteFlowSummary(roundId)
    refresh()
  }

  const handleOpenSendToPrepNotes = (roundId: string) => {
    setSendFormOpenRoundId(sendFormOpenRoundId === roundId ? null : roundId)
  }

  const handleSendToPrepNotes = (roundId: string, text: string) => {
    if (!onSendToPrepNotes || !sendAuthorId.trim()) return
    onSendToPrepNotes({ roundId, authorId: sendAuthorId.trim(), text })
    setSentToPrepNotesRoundIds((prev) => new Set(prev).add(roundId))
    setSendFormOpenRoundId(null)
    setSendAuthorId(signedInContributorId ?? "")
    setHasEditedSendAuthorId(false)
  }

  const updateEntrySpeech = (index: number, speech: string) =>
    setExtractEntries((prev) => prev.map((entry, i) => (i === index ? { ...entry, speech } : entry)))

  const updateEntryTranscript = (index: number, transcriptText: string) =>
    setExtractEntries((prev) => prev.map((entry, i) => (i === index ? { ...entry, transcriptText } : entry)))

  const addExtractEntry = () => setExtractEntries((prev) => [...prev, { ...EMPTY_EXTRACT_ENTRY }])

  const removeExtractEntry = (index: number) =>
    setExtractEntries((prev) => (prev.length === 1 ? prev : prev.filter((_, i) => i !== index)))

  const toggleDictation = (index: number) => {
    setDictationTargetIndex(index)
    if (dictation.isListening && dictationTargetIndex === index) {
      dictation.stop()
    } else {
      dictation.start()
    }
  }

  const handleExtract = async () => {
    const roundId = extractRoundId.trim()
    const trimmedEntries = extractEntries
      .map((entry) => ({ speech: entry.speech.trim(), transcriptText: entry.transcriptText.trim() }))
      .filter((entry) => entry.speech && entry.transcriptText)

    if (!roundId || trimmedEntries.length === 0) {
      setExtractError("Round ID and at least one speech with transcript text are required.")
      return
    }

    setExtractLoading(true)
    setExtractError(null)
    setExtractStatus(null)
    try {
      const existing = getFlowSummary(roundId)
      const startIndex = existing
        ? existing.summaries.reduce((max, row) => Math.max(max, row.rowIndex + 1), 0)
        : 0
      const { rows: newRows, outcomes } = await extractTranscriptsBulk(trimmedEntries, startIndex, (entry) =>
        requestTranscriptExtraction(entry),
      )
      if (newRows.length > 0) {
        saveFlowSummary({
          roundId,
          summaries: [...(existing?.summaries ?? []), ...newRows],
        })
      }
      const { extractedCount, errorCount } = summarizeBulkTranscriptOutcomes(outcomes)
      if (errorCount > 0) {
        setExtractError(
          `${errorCount} of ${trimmedEntries.length} speech${trimmedEntries.length === 1 ? "" : "es"} failed to extract` +
            (extractedCount > 0 ? `; ${extractedCount} succeeded.` : "."),
        )
      } else {
        setExtractStatus(
          `Extracted ${extractedCount} speech${extractedCount === 1 ? "" : "es"} successfully.`,
        )
      }
      setExtractEntries([{ ...EMPTY_EXTRACT_ENTRY }])
      refresh()
    } catch (e) {
      setExtractError(e instanceof Error ? e.message : "Transcript extraction failed.")
    } finally {
      setExtractLoading(false)
    }
  }

  if (records === null) {
    return <div className="p-6 text-sm text-muted-foreground">Loading flow summaries…</div>
  }

  return (
    <PanelShell
      title="Speech Transcript Summaries"
      description="Per-argument summaries derived from each round's flow, with suggested cross-examination questions and extension ideas for anything still unanswered."
    >
      <PanelSection
        title="Generate from raw speech text"
        description="Paste one or more speech transcripts and let AI extract each one's claims, warrants, impacts, and evidence into this round's flow summary — no manually flowed grid required."
        className="rounded-lg border border-border p-4 space-y-4"
      >
        <div className="space-y-1.5">
          <Label htmlFor="flow-summaries-extract-round-id">Round ID</Label>
          <Input
            id="flow-summaries-extract-round-id"
            value={extractRoundId}
            onChange={(e) => setExtractRoundId(e.target.value)}
            placeholder="round-1"
            className="sm:max-w-xs"
          />
        </div>

        <div className="space-y-3">
          {extractEntries.map((entry, index) => (
            <div key={index} className="rounded-md border border-border/60 p-3 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor={`flow-summaries-extract-speech-${index}`}>
                  Speech {extractEntries.length > 1 ? index + 1 : ""}
                </Label>
                {extractEntries.length > 1 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => removeExtractEntry(index)}
                  >
                    Remove
                  </Button>
                )}
              </div>
              <Input
                id={`flow-summaries-extract-speech-${index}`}
                value={entry.speech}
                onChange={(e) => updateEntrySpeech(index, e.target.value)}
                placeholder="1AC"
                className="sm:max-w-xs"
              />
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor={`flow-summaries-extract-transcript-${index}`}>Transcript text</Label>
                  {dictation.isSupported ? (
                    <Button
                      type="button"
                      size="sm"
                      variant={dictation.isListening && dictationTargetIndex === index ? "destructive" : "outline"}
                      onClick={() => toggleDictation(index)}
                    >
                      {dictation.isListening && dictationTargetIndex === index ? "Stop recording" : "🎤 Record"}
                    </Button>
                  ) : (
                    <span className="text-xs text-muted-foreground">
                      Microphone dictation isn't supported in this browser.
                    </span>
                  )}
                </div>
                <Textarea
                  id={`flow-summaries-extract-transcript-${index}`}
                  value={entry.transcriptText}
                  onChange={(e) => updateEntryTranscript(index, e.target.value)}
                  placeholder="Paste the speech's text here, or click Record to dictate it…"
                  rows={5}
                />
                <FallacyHints text={entry.transcriptText} />
                {dictation.isListening && dictationTargetIndex === index && (
                  <p className="text-xs text-muted-foreground">Listening… speak now.</p>
                )}
                {dictation.error && dictationTargetIndex === index && (
                  <p className="text-sm text-destructive">{dictation.error}</p>
                )}
              </div>
            </div>
          ))}
        </div>

        <Button type="button" size="sm" variant="outline" onClick={addExtractEntry}>
          + Add another speech
        </Button>

        {extractError && <p className="text-sm text-destructive">{extractError}</p>}
        {extractStatus && !extractError && <p className="text-sm text-muted-foreground">{extractStatus}</p>}

        <Button onClick={handleExtract} disabled={extractLoading}>
          {extractLoading
            ? "Extracting…"
            : extractEntries.length > 1
              ? `Extract ${extractEntries.length} speeches with AI`
              : "Extract with AI"}
        </Button>
      </PanelSection>

      {(linked.pending || linked.missing) && (
        <p
          role="status"
          className="rounded-md border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground"
        >
          {linked.pending
            ? `Looking for round ${linked.linkedId}'s saved summary in your account…`
            : pull === "checked"
              ? `There's no saved summary for round ${linked.linkedId} on this device or in your account. Generate one above, or open the round's flow and derive it there.`
              : `There's no saved summary for round ${linked.linkedId} on this device yet, and your account couldn't be checked (signed out or offline). Generate one above, or open the round's flow and derive it there.`}
        </p>
      )}

      {records.length === 0 ? (
        <EmptyState
          title="No flow summaries yet."
          message="Summaries fill in once a round's flow is derived into per-argument summaries and saved, or generated above from raw speech text."
        />
      ) : (
        records.map((record) => {
          const rows = record.summaries.filter((row) => !row.isHeading)
          const unanswered = rankUnansweredRowsByStrength(rows)
          const crossExamQuestions = suggestCrossExamQuestions(unanswered)
          const extensionIdeas = suggestExtensionIdeas(unanswered)

          const isLinked = record.roundId === linked.linkedId

          return (
            <div
              key={record.roundId}
              ref={isLinked ? linked.ref : undefined}
              data-linked={isLinked || undefined}
              aria-current={isLinked ? "true" : undefined}
              className={`rounded-lg border p-4 ${isLinked ? "border-primary ring-2 ring-primary/30" : "border-border"}`}
            >
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-foreground">Round {record.roundId}</h2>
                <div className="flex items-center gap-2">
                  {onSendToPrepNotes &&
                    (sentToPrepNotesRoundIds.has(record.roundId) ? (
                      <Badge variant="outline">✓ Sent to Prep Notes</Badge>
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleOpenSendToPrepNotes(record.roundId)}
                      >
                        Send to Prep Notes
                      </Button>
                    ))}
                  <Button size="sm" variant="ghost" onClick={() => handleClear(record.roundId)}>
                    Clear
                  </Button>
                </div>
              </div>
              <SummaryText text={buildFlowSummaryTextFromRows(rows)} />
              {sendFormOpenRoundId === record.roundId && (
                <div className="mt-3 space-y-2 rounded-md border border-border p-3">
                  <p className="text-xs text-muted-foreground">
                    Send this round's summary above to Prep Notes as a round-anchored note.
                  </p>
                  <div className="grid gap-2 sm:grid-cols-[minmax(0,220px)_auto] sm:items-end">
                    <div className="space-y-1">
                      <Label htmlFor={`flow-summaries-send-author-${record.roundId}`}>Your name</Label>
                      <Input
                        id={`flow-summaries-send-author-${record.roundId}`}
                        value={sendAuthorId}
                        onChange={(e) => {
                          setSendAuthorId(e.target.value)
                          setHasEditedSendAuthorId(true)
                        }}
                        className="h-8 text-xs"
                      />
                    </div>
                    <Button
                      size="sm"
                      disabled={!sendAuthorId.trim()}
                      onClick={() => handleSendToPrepNotes(record.roundId, buildFlowSummaryTextFromRows(rows))}
                    >
                      Send
                    </Button>
                  </div>
                </div>
              )}
              {unanswered.length > 0 && (
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  <div>
                    <h3 className="mb-2 text-xs font-semibold uppercase text-muted-foreground">
                      Cross-Examination Questions
                      <span className="ml-1.5 normal-case font-normal">(strongest first)</span>
                    </h3>
                    <ul className="space-y-1.5">
                      {crossExamQuestions.map((question, index) => (
                        <li
                          key={index}
                          className="flex items-start gap-2 rounded-md border border-border px-3 py-2 text-sm text-foreground"
                        >
                          <Badge variant="outline" className="whitespace-nowrap">Q{index + 1}</Badge>
                          {unanswered[index]?.evidenceStatus && (
                            <Badge variant="secondary" className="whitespace-nowrap text-[10px]">
                              {unanswered[index].evidenceStatus}
                            </Badge>
                          )}
                          {question}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <h3 className="mb-2 text-xs font-semibold uppercase text-muted-foreground">
                      Extension Ideas
                      <span className="ml-1.5 normal-case font-normal">(strongest first)</span>
                    </h3>
                    <ul className="space-y-1.5">
                      {extensionIdeas.map((idea, index) => (
                        <li
                          key={index}
                          className="flex items-start gap-2 rounded-md border border-border px-3 py-2 text-sm text-foreground"
                        >
                          <Badge variant="outline" className="whitespace-nowrap">Ext{index + 1}</Badge>
                          {unanswered[index]?.evidenceStatus && (
                            <Badge variant="secondary" className="whitespace-nowrap text-[10px]">
                              {unanswered[index].evidenceStatus}
                            </Badge>
                          )}
                          {idea}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}
            </div>
          )
        })
      )}
    </PanelShell>
  )
}
