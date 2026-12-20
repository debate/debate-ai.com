/**
 * @fileoverview Flow-in-Speech Flow Annotations panel — the "(a) a
 * video-player UI (`debate-videos`) that lets a viewer drop an annotation at
 * the current playback position, persisted through `flowAnnotations.ts`,
 * and jump back to one" follow-up named under idea #15 ("Flow-in-Speech Flow
 * Annotations") in TODO.md.
 *
 * Reads the currently loaded recording from `debate-videos`'s
 * `useVideoPlayerStore` (the same persistent player mounted at the app
 * root) so a viewer can drop an annotation at the live playback position
 * with one click, or type a manual `m:ss` timestamp when nothing is
 * playing. Annotations dropped against the live position also record which
 * video they belong to (`FlowAnnotation.videoId`), so "Jump to" (via the
 * shared `jumpToAnnotation` helper) either seeks that exact recording in
 * place, or switches the persistent player to it first via
 * `useVideoPlayerStore.setActiveVideo` when a different recording is
 * currently loaded. No new annotation-model or persistence logic is
 * introduced — this composes the
 * already-existing `flow/flow-annotations.ts` + `state/flowAnnotations.ts`
 * with the already-existing video player.
 *
 * Also subscribes to the browser's `storage` event via `flow/live-update.ts`'s
 * `isFlowAnnotationsPanelLiveUpdateStorageEvent`, so an annotation dropped or
 * cleared in another browser tab refreshes this panel's rendered list here
 * too — the `storage` event never fires in the tab that made the write, only
 * in other tabs. This is distinct from `FlowSpreadsheet`'s own
 * `isFlowLiveUpdateStorageEvent`-driven grid badge refresh, which only
 * force-refreshes AG Grid cells, not this standalone list view.
 *
 * A `?annotation=<id>` deep link (`buildFlowAnnotationOpenHref` in
 * `state/flowAnnotationLinks.ts`, the link Settings → Saved data → **Flow
 * Annotations** → **Manage** puts on each saved annotation) outlines that
 * annotation, marks it `aria-current` and scrolls it into view once. The
 * store has no account merge of its own — the shared tool-record sync pulls
 * `flowAnnotations` (`useToolRecordPullStatus`) and its write fires the
 * `storage` event this panel already refreshes on — so until that pull has
 * reached the collection, an annotation not found yet reads as being looked
 * for in the account; afterwards a `role="status"` note says whether the
 * account was checked. The note shows even when no annotations are saved.
 *
 * @module panels/FlowAnnotationsPanel
 */

"use client"

import { useEffect, useState } from "react"
import { Badge } from "@debate-ai/round/src/ui/primitives/badge"
import { Button } from "@debate-ai/round/src/ui/primitives/button"
import { Input } from "@debate-ai/round/src/ui/primitives/input"
import { Label } from "@debate-ai/round/src/ui/primitives/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@debate-ai/round/src/ui/primitives/select"
import { Textarea } from "@debate-ai/round/src/ui/primitives/textarea"
import { EmptyState, PanelShell } from "@debate-ai/round/src/ui/panels/panel-shell"
import { sendYouTubeCommand, useVideoPlayerStore } from "@debate-ai/videos"
import {
  createFlowAnnotation,
  filterFlowAnnotations,
  formatAnnotationTimestamp,
  jumpToAnnotation,
  parseAnnotationTimestamp,
  parseBoxPathInput,
} from "@debate-ai/round/src/flow/flow-annotations"
import { buildFlowAnnotationsExportText, flowAnnotationsExportFilename } from "../flow/flow-annotations-export"
import { AnnotationDensityScrubber } from "../flow/AnnotationDensityScrubber"
import { isFlowAnnotationsPanelLiveUpdateStorageEvent } from "@debate-ai/round/src/flow/live-update"
import {
  buildFlowAnnotationsPanelView,
  deleteFlowAnnotation,
  saveFlowAnnotation,
} from "../state/flowAnnotations"
import type { AnnotationFilter, FlowAnnotation } from "@debate-ai/round/src/flow/flow-annotations"
import { useLinkedItem } from "../hooks/useLinkedItem"
import { useToolRecordPullStatus } from "../hooks/useToolRecordPullStatus"
import { FLOW_ANNOTATION_LINK_PARAM } from "../state/flowAnnotationLinks"

const ANY_VALUE = "__any__"

function newAnnotationId(): string {
  return `anno-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

/** Every distinct value of `field` present across `annotations`, in first-seen order, skipping unset values. */
function collectDistinctValues(
  annotations: FlowAnnotation[],
  field: "speechId" | "speaker" | "tag",
): string[] {
  const values: string[] = []
  for (const annotation of annotations) {
    const value = annotation[field]
    if (value && !values.includes(value)) values.push(value)
  }
  return values
}

/** Every distinct `flowId` present across `annotations`, in first-seen order. */
function collectDistinctFlowIds(annotations: FlowAnnotation[]): number[] {
  const values: number[] = []
  for (const annotation of annotations) {
    if (!values.includes(annotation.flowId)) values.push(annotation.flowId)
  }
  return values
}

/**
 * Renders the Flow Annotations panel: a form to drop a new annotation
 * (against the live video position or a manual timestamp) and every
 * persisted annotation, newest first, each with a "Jump to" action (enabled
 * whenever it has a recording attached — switching the player to that
 * recording first if a different one is currently loaded) and a "Clear"
 * action.
 *
 * Reads localStorage on mount only (client-side), so it renders a loading
 * state during SSR/hydration rather than throwing.
 */
export function FlowAnnotationsPanel() {
  const {
    activeVideoId,
    activeVideoTitle,
    isPlaying,
    getCurrentTimeRef,
    setIsPlaying,
    setActiveVideo,
  } = useVideoPlayerStore()

  const [annotations, setAnnotations] = useState<FlowAnnotation[] | null>(null)
  const [liveSeconds, setLiveSeconds] = useState(0)
  const [flowId, setFlowId] = useState("")
  const [speechId, setSpeechId] = useState("")
  const [boxPathInput, setBoxPathInput] = useState("")
  const [note, setNote] = useState("")
  const [speaker, setSpeaker] = useState("")
  const [tag, setTag] = useState("")
  const [useLivePosition, setUseLivePosition] = useState(true)
  const [manualTimestamp, setManualTimestamp] = useState("0:00")
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState<AnnotationFilter>({})
  const annotationsPull = useToolRecordPullStatus("flowAnnotations")
  const linkedAnnotation = useLinkedItem<HTMLDivElement>(
    FLOW_ANNOTATION_LINK_PARAM,
    annotations === null ? null : annotations.map((annotation) => annotation.id),
    annotationsPull !== "pending",
  )

  useEffect(() => {
    setAnnotations(buildFlowAnnotationsPanelView())
  }, [])

  useEffect(() => {
    if (!activeVideoId || !isPlaying) return
    const interval = setInterval(() => {
      setLiveSeconds(getCurrentTimeRef ? getCurrentTimeRef() : 0)
    }, 250)
    return () => clearInterval(interval)
  }, [activeVideoId, isPlaying, getCurrentTimeRef])

  const refresh = () => setAnnotations(buildFlowAnnotationsPanelView())

  /**
   * Live-update the rendered annotation list when another browser tab drops
   * or clears an annotation.
   */
  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (!isFlowAnnotationsPanelLiveUpdateStorageEvent(event)) return
      refresh()
    }
    window.addEventListener("storage", handleStorage)
    return () => window.removeEventListener("storage", handleStorage)
  }, [])

  const handleAdd = () => {
    const trimmedFlowId = flowId.trim()
    const parsedFlowId = Number(trimmedFlowId)
    if (!trimmedFlowId || !Number.isFinite(parsedFlowId) || !Number.isInteger(parsedFlowId)) {
      setError("Flow ID must be a whole number.")
      return
    }
    if (!speechId.trim()) {
      setError("Speech ID is required (e.g. \"1AC\").")
      return
    }
    const boxPath = parseBoxPathInput(boxPathInput)
    if (boxPath === null) {
      setError("Box path must be comma-separated whole numbers (e.g. \"0, 1\").")
      return
    }

    const useLive = useLivePosition && Boolean(activeVideoId)
    const timestampMs = useLive
      ? Math.round((getCurrentTimeRef ? getCurrentTimeRef() : 0) * 1000)
      : parseAnnotationTimestamp(manualTimestamp)
    if (timestampMs === null) {
      setError("Timestamp must be a valid m:ss (or h:mm:ss) position.")
      return
    }

    try {
      const annotation = createFlowAnnotation({
        id: newAnnotationId(),
        flowId: parsedFlowId,
        boxPath,
        speechId: speechId.trim(),
        timestampMs,
        createdAt: Date.now(),
        note,
        videoId: useLive ? (activeVideoId ?? undefined) : undefined,
        videoTitle: useLive ? (activeVideoTitle ?? undefined) : undefined,
        speaker,
        tag,
      })
      saveFlowAnnotation(annotation)
      setNote("")
      setSpeaker("")
      setTag("")
      setError(null)
      refresh()
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not create annotation.")
    }
  }

  const handleJump = (annotation: FlowAnnotation) => {
    jumpToAnnotation(annotation, {
      activeVideoId,
      setActiveVideo,
      seekTo: (timestampMs) => sendYouTubeCommand("seekTo", [timestampMs / 1000, true]),
      playVideo: () => sendYouTubeCommand("playVideo"),
      setIsPlaying,
    })
  }

  const handleClear = (id: string) => {
    deleteFlowAnnotation(id)
    refresh()
  }

  /** Mirrors `PreRoundBriefingsPanel.tsx`'s anchor+Blob download pattern. */
  const handleDownload = (targetFlowId: number) => {
    if (annotations === null) return
    const text = buildFlowAnnotationsExportText(annotations, targetFlowId)
    const blob = new Blob([text], { type: "text/plain" })
    const url = URL.createObjectURL(blob)

    const link = document.createElement("a")
    link.href = url
    link.download = flowAnnotationsExportFilename(targetFlowId)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }

  if (annotations === null) {
    return <div className="p-6 text-sm text-muted-foreground">Loading flow annotations…</div>
  }

  const filteredAnnotations = filterFlowAnnotations(annotations, filter)

  return (
    <PanelShell
      title="Flow-in-Speech Annotations"
      description="While watching a streamed or recorded round, drop a timestamped note tied to a specific flow argument, then jump straight back to it later."
    >
      <div className="rounded-lg border border-border p-4 space-y-4">
        <p className="text-sm text-foreground">
          {activeVideoId ? (
            <>
              Now playing: <span className="font-medium">{activeVideoTitle ?? activeVideoId}</span>{" "}
              <Badge variant="outline">{formatAnnotationTimestamp(liveSeconds * 1000)}</Badge>
            </>
          ) : (
            <span className="text-muted-foreground">No video is currently playing.</span>
          )}
        </p>

        <div className="flex flex-wrap gap-4">
          <div className="space-y-1.5">
            <Label htmlFor="annotation-flow-id">Flow ID</Label>
            <Input
              id="annotation-flow-id"
              value={flowId}
              onChange={(e) => setFlowId(e.target.value)}
              placeholder="1"
              className="w-28"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="annotation-speech-id">Speech</Label>
            <Input
              id="annotation-speech-id"
              value={speechId}
              onChange={(e) => setSpeechId(e.target.value)}
              placeholder="1AC"
              className="w-28"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="annotation-box-path">Box path</Label>
            <Input
              id="annotation-box-path"
              value={boxPathInput}
              onChange={(e) => setBoxPathInput(e.target.value)}
              placeholder="0, 1"
              className="w-32"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="annotation-speaker">Speaker (optional)</Label>
            <Input
              id="annotation-speaker"
              value={speaker}
              onChange={(e) => setSpeaker(e.target.value)}
              placeholder="Jordan"
              className="w-32"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="annotation-tag">Tag (optional)</Label>
            <Input
              id="annotation-tag"
              value={tag}
              onChange={(e) => setTag(e.target.value)}
              placeholder="solvency"
              className="w-32"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-end gap-4">
          <div className="space-y-1.5">
            <Label htmlFor="annotation-timestamp-mode">Timestamp</Label>
            <div className="flex items-center gap-2">
              <Button
                id="annotation-timestamp-mode"
                type="button"
                size="sm"
                variant={useLivePosition ? "default" : "outline"}
                onClick={() => setUseLivePosition(true)}
                disabled={!activeVideoId}
              >
                Current position
              </Button>
              <Button
                type="button"
                size="sm"
                variant={!useLivePosition ? "default" : "outline"}
                onClick={() => setUseLivePosition(false)}
              >
                Manual
              </Button>
            </div>
          </div>
          {!useLivePosition && (
            <div className="space-y-1.5">
              <Label htmlFor="annotation-manual-timestamp">m:ss</Label>
              <Input
                id="annotation-manual-timestamp"
                value={manualTimestamp}
                onChange={(e) => setManualTimestamp(e.target.value)}
                placeholder="1:30"
                className="w-24"
              />
            </div>
          )}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="annotation-note">Note (optional)</Label>
          <Textarea
            id="annotation-note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Solvency claim starts here…"
            className="min-h-16"
          />
        </div>

        <Button onClick={handleAdd}>Drop annotation</Button>
        {error && <p className="text-sm text-destructive">{error}</p>}
      </div>

      {(linkedAnnotation.pending || linkedAnnotation.missing) && (
        <p
          role="status"
          className="rounded-md border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground"
        >
          {linkedAnnotation.pending
            ? "Looking for the linked annotation in your account…"
            : annotationsPull === "checked"
              ? "The linked annotation isn't on this device or in your account. It may have been cleared — drop it again above."
              : "The linked annotation isn't on this device, and your account couldn't be checked (signed out or offline)."}
        </p>
      )}

      {annotations.length === 0 ? (
        <EmptyState
          title="No flow annotations yet."
          message="Drop one above while watching a round to see it here."
        />
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-end gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="annotation-filter-flow">Flow</Label>
              <Select
                value={filter.flowId !== undefined ? String(filter.flowId) : ANY_VALUE}
                onValueChange={(value) =>
                  setFilter((prev) => ({
                    ...prev,
                    flowId: value === ANY_VALUE ? undefined : Number(value),
                  }))
                }
              >
                <SelectTrigger id="annotation-filter-flow" className="w-28">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ANY_VALUE}>Any flow</SelectItem>
                  {collectDistinctFlowIds(annotations).map((id) => (
                    <SelectItem key={id} value={String(id)}>
                      Flow {id}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="annotation-filter-speech">Speech</Label>
              <Select
                value={filter.speechId ?? ANY_VALUE}
                onValueChange={(value) =>
                  setFilter((prev) => ({ ...prev, speechId: value === ANY_VALUE ? undefined : value }))
                }
              >
                <SelectTrigger id="annotation-filter-speech" className="w-32">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ANY_VALUE}>Any speech</SelectItem>
                  {collectDistinctValues(annotations, "speechId").map((speechId) => (
                    <SelectItem key={speechId} value={speechId}>
                      {speechId}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="annotation-filter-speaker">Speaker</Label>
              <Select
                value={filter.speaker ?? ANY_VALUE}
                onValueChange={(value) =>
                  setFilter((prev) => ({ ...prev, speaker: value === ANY_VALUE ? undefined : value }))
                }
              >
                <SelectTrigger id="annotation-filter-speaker" className="w-36">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ANY_VALUE}>Any speaker</SelectItem>
                  {collectDistinctValues(annotations, "speaker").map((speaker) => (
                    <SelectItem key={speaker} value={speaker}>
                      {speaker}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="annotation-filter-tag">Tag</Label>
              <Select
                value={filter.tag ?? ANY_VALUE}
                onValueChange={(value) =>
                  setFilter((prev) => ({ ...prev, tag: value === ANY_VALUE ? undefined : value }))
                }
              >
                <SelectTrigger id="annotation-filter-tag" className="w-36">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ANY_VALUE}>Any tag</SelectItem>
                  {collectDistinctValues(annotations, "tag").map((tag) => (
                    <SelectItem key={tag} value={tag}>
                      {tag}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {filter.flowId !== undefined && (
              <Button size="sm" variant="outline" onClick={() => handleDownload(filter.flowId!)}>
                Download annotations
              </Button>
            )}
            {(filter.flowId !== undefined || filter.speechId || filter.speaker || filter.tag) && (
              <Button size="sm" variant="ghost" onClick={() => setFilter({})}>
                Clear filters
              </Button>
            )}
          </div>

          {filter.flowId !== undefined && filteredAnnotations.length > 0 && (
            <AnnotationDensityScrubber annotations={filteredAnnotations} onJump={handleJump} />
          )}

          {filteredAnnotations.length === 0 ? (
            <EmptyState title="No annotations match the current filter." />
          ) : (
            <div className="space-y-2">
              {filteredAnnotations.map((annotation) => {
                const canJump = Boolean(annotation.videoId)
                const isLinked = annotation.id === linkedAnnotation.linkedId
                return (
                  <div
                    key={annotation.id}
                    ref={isLinked ? linkedAnnotation.ref : undefined}
                    data-linked={isLinked || undefined}
                    aria-current={isLinked ? "true" : undefined}
                    className={`flex flex-wrap items-start justify-between gap-2 rounded-md border px-3 py-2 ${isLinked ? "border-primary ring-2 ring-primary/30" : "border-border"}`}
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        <Badge variant="outline">{formatAnnotationTimestamp(annotation.timestampMs)}</Badge>
                        <span>Flow {annotation.flowId}</span>
                        <span>{annotation.speechId}</span>
                        <span>box [{annotation.boxPath.join(", ")}]</span>
                        {annotation.speaker && <Badge variant="secondary">{annotation.speaker}</Badge>}
                        {annotation.tag && <Badge variant="secondary">{annotation.tag}</Badge>}
                      </div>
                      {annotation.note && <p className="text-sm text-foreground">{annotation.note}</p>}
                    </div>
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleJump(annotation)}
                        disabled={!canJump}
                        title={
                          canJump
                            ? annotation.videoId === activeVideoId
                              ? undefined
                              : "Switch to this annotation's recording and jump to it"
                            : "This annotation has no recording attached"
                        }
                      >
                        Jump to
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => handleClear(annotation.id)}>
                        Clear
                      </Button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}
    </PanelShell>
  )
}
