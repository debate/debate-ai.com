/**
 * @fileoverview Coach Materials panel — the "(c) a materials-upload/coach
 * chat panel UI" follow-up named under idea #8 ("Video-Lecture-Training
 * Coach AI") in TODO.md's Product Feature Ideas list, plus follow-up (b)'s
 * real AI Q&A call.
 *
 * Lets a coach upload grounding materials (lecture transcripts, camp
 * materials, instructional documents, practice-round recordings) through
 * the already-persisted `state/coachMaterials.ts` (`saveCoachMaterial`,
 * `deleteCoachMaterial`), lists every persisted material grouped by kind via
 * the new `buildCoachMaterialLibraryFromStore`, and lets a coach ask the
 * team coach AI a question — previewing which materials it would draw on
 * via `findRelevantMaterialsFromStore` plus the already-existing
 * `buildGroundedCoachPrompt`, then calling `requestTeamCoachAnswer` for a
 * real, grounded answer. No new material-scoring or grouping logic is
 * introduced here.
 *
 * A "Upload a document" file input calls the new
 * `document-material-extraction.ts`'s `extractMaterialTextFromDocument` to
 * fill the Material text field from an uploaded .docx/.txt/.md file instead
 * of requiring it to be pasted in by hand, closing the "document" half of
 * follow-up (a) named under idea #8 in TODO.md. A "🎤 Record" button next to
 * the same field, wired to `hooks/useMicrophoneTranscription.ts`, dictates
 * directly into it via the browser's own Web Speech API, closing the
 * remaining "recording" half (no server-side/paid transcription service
 * exists in this repo) — mirroring idea #6's identical fix in
 * `debate-round`'s `FlowSummariesPanel`.
 *
 * The "Ask the coach" section also renders and persists a conversation
 * history (`state/coachConversation.ts`), feeding prior turns back into
 * `requestTeamCoachAnswer` so a follow-up question can build on an earlier
 * answer, closing the "No conversation history" Known gap recorded in
 * `packages/platform/debate-help-docs/content/docs/internals/coach-materials.mdx`.
 *
 * A search/filter bar (keyword search plus a tag dropdown, both backed by
 * the new `filterCoachMaterials`/`listCoachMaterialTags` in
 * `team-coach-materials.ts`) sits above the material list once at least one
 * material exists, closing the "material tagging and a search/filter bar
 * once a library grows past a handful of uploads" follow-up named under
 * idea #8 in TODO.md.
 *
 * Each material also has an "Edit" action (loads it back into the form,
 * saving in place instead of always creating a new record) and a "History"
 * toggle listing every version `state/coachMaterialVersions.ts` snapshotted
 * before an overwrite, each restorable — closing the "No version history
 * for a material that gets re-uploaded/edited" Known gap recorded in
 * `packages/platform/debate-help-docs/content/docs/internals/coach-materials.mdx`.
 *
 * Also live-updates across browser tabs: a `storage`-event listener (see
 * `state/live-update.ts#isCoachMaterialsPanelLiveUpdateStorageEvent`)
 * refreshes the material library, tag list, pending-review queue, an open
 * material's version history, and the conversation history whenever another
 * tab saves, edits, deletes, reviews, restores, or clears one of them —
 * closing the "Every other localStorage-backed panel in this repo still has
 * no cross-tab live-update mechanism" Known gap noted in
 * `shared-flow-sync.md`, for this panel.
 *
 * Saves/deletes route through the new `hooks/useCoachMaterialsSync.ts`
 * (`saveMaterial`/`deleteMaterial` in place of calling
 * `state/coachMaterials.ts`'s `saveCoachMaterial`/`deleteCoachMaterial`
 * directly) so materials and their version history follow a signed-in user
 * across devices instead of staying per-browser — closing the "Account sync
 * for coach materials (and their version history)" follow-up named under
 * idea #8 in TODO.md.
 *
 * A "Pending review" section lists every material not yet approved (every
 * new upload, every edit, and every restored version — see
 * `saveCoachMaterial`/`materialFromVersion`'s doc comments) with
 * Approve/Reject actions gated behind a typed-in "Reviewer name" (this repo
 * has no roles system to verify a real "team coach" identity, so the field
 * is honest free-form input, mirroring `debate-search-evidence`'s
 * `reviewer-permissions.ts` doc comment on the same limitation), closing the
 * "reviewer/approval workflow before a saved material is available to the
 * team coach" follow-up named under idea #8 in TODO.md. Only an
 * `"approved"`-or-legacy-unset material grounds "Ask the coach" — see
 * `state/coachMaterials.ts#findRelevantMaterialsFromStore`. Each material's
 * status shows as a badge in the main grouped list too, with a rejection's
 * reviewer note shown alongside it.
 *
 * A `linkedMaterialId` (the Coaching page passes the `?material=<id>` deep
 * link Settings → More saved work → **Manage** puts on each saved coach
 * material, `saved_coach_materials`, whose `client_id` is the material's `id`)
 * names one material: it is outlined, marked `aria-current` and scrolled into
 * view once, also when it only arrives with the account merge. A material
 * waiting for review is outlined in Pending review (next to Approve/Reject)
 * instead of the main list; once reviewed, the outline moves to the main list. While that
 * merge is still running, an id that isn't here yet shows "Looking for the
 * linked material in your account…"; once it settles, an id still missing
 * shows a note saying whether the account was checked. A material the
 * search/tag filter hides shows a note too. The prop keeps this package free of `next/navigation`.
 *
 * When the account refuses or never gets a material's delete, an alert says so
 * with **Try again** and **Dismiss**; it sits outside the materials list, so it
 * still shows when the deleted material was the last one.
 *
 * @module panels/CoachMaterialsPanel
 */

"use client"

import type React from "react"
import { useEffect, useRef, useState } from "react"
import { EmptyState, PanelSection, PanelShell, SummaryText } from "@debate-ai/research-evidence/src/ui/panels/panel-shell"
import { Badge } from "../ui/primitives/badge"
import { Button } from "../ui/primitives/button"
import { Input } from "../ui/primitives/input"
import { Label } from "../ui/primitives/label"
import { Textarea } from "../ui/primitives/textarea"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../ui/primitives/select"
import {
  buildGroundedCoachPrompt,
  COACH_MATERIAL_KIND_LABELS,
  COACH_MATERIAL_KIND_ORDER,
  COACH_MATERIAL_STATUS_LABELS,
  type CoachMaterialKind,
  type CoachMaterialMatch,
  type CoachMaterialStatus,
} from "../coach/team-coach-materials"
import { requestTeamCoachAnswer } from "../coach/team-coach-client"
import {
  DEFAULT_COACH_PERSONA_ID,
  listCoachPersonas,
  resolveCoachPersona,
  type CoachPersonaId,
} from "../coach/coach-personas"
import { extractMaterialTextFromDocument } from "../coach/document-material-extraction"
import { appendDictatedSegment } from "../coach/microphone-transcription"
import { useMicrophoneTranscription } from "../hooks/useMicrophoneTranscription"
import { useCoachMaterialsSync } from "../hooks/useCoachMaterialsSync"
import {
  buildCoachMaterialLibraryFromStore,
  findRelevantMaterialsFromStore,
  listCoachMaterialTagsFromStore,
  listPendingCoachMaterialsFromStore,
} from "../state/coachMaterials"
import {
  listVersionsForMaterial,
  materialFromVersion,
  type CoachMaterialVersion,
} from "../state/coachMaterialVersions"
import {
  appendCoachConversationTurn,
  clearCoachConversationHistory,
  listCoachConversationTurns,
} from "../state/coachConversation"
import { isCoachMaterialsPanelLiveUpdateStorageEvent } from "../state/live-update"
import {
  getCoachPersonaPreference,
  isCoachPersonaPreferencesStorageEvent,
  saveCoachPersonaPreference,
} from "../state/coachPersonaPreferences"
import type { CoachConversationTurn, CoachMaterial, CoachMaterialLibrary } from "../coach/team-coach-materials"

// The labels and display order live with the material model itself, so the
// form, the badges and `buildCoachMaterialLibrary`'s grouping stay in step.
const KIND_LABELS = COACH_MATERIAL_KIND_LABELS

const KIND_OPTIONS = COACH_MATERIAL_KIND_ORDER

const COACH_PERSONAS = listCoachPersonas()

type FormState = {
  kind: CoachMaterialKind
  title: string
  topic: string
  tags: string
  text: string
}

const EMPTY_FORM: FormState = {
  kind: "lecture_transcript",
  title: "",
  topic: "",
  tags: "",
  text: "",
}

function parseTags(raw: string): string[] {
  return raw
    .split(",")
    .map((tag) => tag.trim())
    .filter((tag) => tag.length > 0)
}

/** Badge variant for a material's review status — approved reads as neutral (the pre-workflow default), pending/rejected stand out. */
const STATUS_BADGE_VARIANT: Record<CoachMaterialStatus, "secondary" | "outline" | "destructive"> = {
  pending: "outline",
  approved: "secondary",
  rejected: "destructive",
}

/** Props for {@link CoachMaterialsPanel}. */
export interface CoachMaterialsPanelProps {
  /**
   * The material a deep link names (`?material=<id>`, read by the page that
   * mounts the panel); it is outlined and scrolled into view. Blank or
   * missing changes nothing.
   */
  linkedMaterialId?: string | null
}

/**
 * Renders the Coach Materials panel: an upload form, every persisted
 * material grouped by kind with a delete action, and an "ask the coach"
 * preview of the materials + grounded prompt a question would draw on.
 *
 * Reads localStorage on mount only (client-side), so it renders a loading
 * state during SSR/hydration rather than throwing.
 */
export function CoachMaterialsPanel({ linkedMaterialId }: CoachMaterialsPanelProps = {}) {
  const [library, setLibrary] = useState<CoachMaterialLibrary | null>(null)
  const [totalUnfiltered, setTotalUnfiltered] = useState(0)
  const [allMaterialIds, setAllMaterialIds] = useState<string[] | null>(null)
  const linkedRef = useRef<HTMLDivElement | null>(null)
  const scrolledTo = useRef<string | null>(null)
  const [allTags, setAllTags] = useState<string[]>([])
  const [filterQuery, setFilterQuery] = useState("")
  const [filterTag, setFilterTag] = useState("")
  const [form, setForm] = useState<FormState>(EMPTY_FORM)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [historyOpenId, setHistoryOpenId] = useState<string | null>(null)
  const [versions, setVersions] = useState<CoachMaterialVersion[]>([])
  const [error, setError] = useState<string | null>(null)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [question, setQuestion] = useState("")
  const [matches, setMatches] = useState<CoachMaterialMatch[] | null>(null)
  const [answer, setAnswer] = useState<string | null>(null)
  const [asking, setAsking] = useState(false)
  const [askError, setAskError] = useState<string | null>(null)
  const [history, setHistory] = useState<CoachConversationTurn[]>([])
  const [personaId, setPersonaId] = useState<CoachPersonaId>(DEFAULT_COACH_PERSONA_ID)
  const [pendingMaterials, setPendingMaterials] = useState<CoachMaterial[]>([])
  const [reviewerName, setReviewerName] = useState("")
  const [rejectReasons, setRejectReasons] = useState<Record<string, string>>({})
  const [reviewError, setReviewError] = useState<string | null>(null)

  const dictation = useMicrophoneTranscription({
    onSegment: (segment) => setForm((prev) => ({ ...prev, text: appendDictatedSegment(prev.text, segment) })),
  })
  const {
    synced,
    ready: syncReady,
    saveMaterial,
    deleteMaterial,
    failedDeleteCount,
    retryFailedDeletes,
    dismissFailedDeletes,
    reviewMaterial,
  } = useCoachMaterialsSync()

  /** Re-reads the unfiltered library: its size and every material's id. */
  const readUnfiltered = () => {
    const all = buildCoachMaterialLibraryFromStore()
    setTotalUnfiltered(all.totalMaterials)
    setAllMaterialIds(all.groups.flatMap((group) => group.materials.map((material) => material.id)))
  }

  useEffect(() => {
    setAllTags(listCoachMaterialTagsFromStore())
    readUnfiltered()
    setHistory(listCoachConversationTurns())
    setPendingMaterials(listPendingCoachMaterialsFromStore())
    setPersonaId(getCoachPersonaPreference("team-coach"))
  }, [])

  /**
   * Follow the saved "Ask the coach" style when it changes elsewhere: another
   * tab, or the account sync adopting the choice made on another device.
   */
  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (!isCoachPersonaPreferencesStorageEvent(event)) return
      setPersonaId(getCoachPersonaPreference("team-coach"))
    }
    window.addEventListener("storage", handleStorage)
    return () => window.removeEventListener("storage", handleStorage)
  }, [])

  const handlePickPersona = (id: CoachPersonaId) => {
    setPersonaId(id)
    saveCoachPersonaPreference("team-coach", id)
  }

  useEffect(() => {
    setLibrary(
      buildCoachMaterialLibraryFromStore({
        query: filterQuery.trim() || undefined,
        tag: filterTag || undefined,
      }),
    )
  }, [filterQuery, filterTag])

  const refresh = () => {
    setLibrary(
      buildCoachMaterialLibraryFromStore({
        query: filterQuery.trim() || undefined,
        tag: filterTag || undefined,
      }),
    )
    setAllTags(listCoachMaterialTagsFromStore())
    readUnfiltered()
    setPendingMaterials(listPendingCoachMaterialsFromStore())
  }

  const linkedId = linkedMaterialId?.trim() || null
  const linkedOnDevice = linkedId !== null && allMaterialIds !== null && allMaterialIds.includes(linkedId)
  // Until the mount-time account merge settles, a linked id that isn't here
  // yet may still be on its way from the account — say so instead of
  // flashing the "not on this device" note.
  const linkedNotFound = linkedId !== null && allMaterialIds !== null && !linkedOnDevice
  const linkedPending = linkedNotFound && !syncReady
  const linkedMissing = linkedNotFound && syncReady
  // A material waiting for review is outlined in Pending review, where its
  // Approve/Reject buttons are; that list ignores the search/tag filter, so
  // it is never hidden by one.
  const linkedInPending = linkedOnDevice && pendingMaterials.some((material) => material.id === linkedId)
  const linkedShown =
    linkedOnDevice &&
    (linkedInPending ||
      (library?.groups.some((group) => group.materials.some((material) => material.id === linkedId)) ?? false))
  /** Whether `material` gets the link's outline in the list `inPending` says it is rendered in. */
  const isLinkedRow = (material: CoachMaterial, inPending: boolean) =>
    material.id === linkedId && inPending === linkedInPending

  // Scrolls the linked material into view once — after it first renders,
  // which can be after the account merge adopts it.
  useEffect(() => {
    if (!linkedShown || !linkedId || scrolledTo.current === linkedId) return
    const node = linkedRef.current
    if (!node) return
    scrolledTo.current = linkedId
    node.scrollIntoView?.({ block: "center" })
  }, [linkedShown, linkedId])

  // Refreshes the rendered view once the mount-time cross-device merge
  // settles, in case it adopted materials or versions this browser didn't
  // have yet.
  useEffect(() => {
    if (!syncReady) return
    refresh()
    if (historyOpenId) setVersions(listVersionsForMaterial(historyOpenId))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [syncReady])

  /**
   * Live-update this panel when another browser tab saves, edits, deletes,
   * reviews, or restores a material or version, or clears the conversation
   * history — a `storage` event never fires in the tab that made the write,
   * only in other same-origin tabs. Only the persisted views re-read; the
   * in-progress upload/edit form draft, reviewer name, reject reasons, and
   * question/answer fields are left untouched.
   */
  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (!isCoachMaterialsPanelLiveUpdateStorageEvent(event)) return
      refresh()
      setHistory(listCoachConversationTurns())
      if (historyOpenId) setVersions(listVersionsForMaterial(historyOpenId))
    }
    window.addEventListener("storage", handleStorage)
    return () => window.removeEventListener("storage", handleStorage)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [historyOpenId, filterQuery, filterTag])

  const handleSave = () => {
    const title = form.title.trim()
    const text = form.text.trim()
    if (!title || !text) {
      setError("Title and material text are required.")
      return
    }

    saveMaterial({
      id: editingId ?? `${form.kind}-${Date.now()}`,
      kind: form.kind,
      title,
      topic: form.topic.trim() || undefined,
      tags: parseTags(form.tags),
      text,
      // Every save (a brand-new upload or an edit to an existing material)
      // goes back through the reviewer/approval workflow rather than
      // silently keeping whatever status the record had before — content
      // just changed, so it needs a fresh review.
      status: "pending",
    })
    setError(null)
    setForm(EMPTY_FORM)
    setEditingId(null)
    if (historyOpenId === editingId) setVersions(listVersionsForMaterial(editingId as string))
    refresh()
  }

  const handleEdit = (material: CoachMaterial) => {
    setForm({
      kind: material.kind,
      title: material.title,
      topic: material.topic ?? "",
      tags: material.tags.join(", "),
      text: material.text,
    })
    setEditingId(material.id)
    setError(null)
  }

  const handleCancelEdit = () => {
    setForm(EMPTY_FORM)
    setEditingId(null)
    setError(null)
  }

  const handleToggleHistory = (materialId: string) => {
    if (historyOpenId === materialId) {
      setHistoryOpenId(null)
      return
    }
    setVersions(listVersionsForMaterial(materialId))
    setHistoryOpenId(materialId)
  }

  const handleRestore = (version: CoachMaterialVersion) => {
    saveMaterial(materialFromVersion(version))
    setVersions(listVersionsForMaterial(version.materialId))
    if (editingId === version.materialId) handleCancelEdit()
    refresh()
  }

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ""
    if (!file) return

    setUploading(true)
    setUploadError(null)
    try {
      const text = await extractMaterialTextFromDocument({ fileName: file.name, content: file })
      const titleFromFile = file.name.replace(/\.[^./]+$/, "")
      setForm((prev) => ({ ...prev, text, title: prev.title.trim() || titleFromFile }))
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Failed to read the uploaded file.")
    } finally {
      setUploading(false)
    }
  }

  const handleDelete = (id: string) => {
    deleteMaterial(id)
    if (editingId === id) handleCancelEdit()
    if (historyOpenId === id) {
      setHistoryOpenId(null)
      setVersions([])
    }
    refresh()
  }

  const handleApprove = (id: string) => {
    const reviewer = reviewerName.trim()
    if (!reviewer) {
      setReviewError("Enter your name to review materials.")
      return
    }
    setReviewError(null)
    reviewMaterial(id, "approved", reviewer)
    refresh()
  }

  const handleReject = (id: string) => {
    const reviewer = reviewerName.trim()
    if (!reviewer) {
      setReviewError("Enter your name to review materials.")
      return
    }
    setReviewError(null)
    reviewMaterial(id, "rejected", reviewer, rejectReasons[id]?.trim() || undefined)
    setRejectReasons((prev) => {
      const next = { ...prev }
      delete next[id]
      return next
    })
    refresh()
  }

  const handleAsk = () => {
    setMatches(findRelevantMaterialsFromStore(question, { limit: 5 }))
    setAnswer(null)
    setAskError(null)
  }

  const handleGetAnswer = async () => {
    const currentMatches = matches ?? findRelevantMaterialsFromStore(question, { limit: 5 })
    setMatches(currentMatches)
    setAsking(true)
    setAskError(null)
    setAnswer(null)
    try {
      const result = await requestTeamCoachAnswer(question, currentMatches, { history, personaId })
      setAnswer(result)
      const turn = appendCoachConversationTurn({ question, answer: result, personaId })
      setHistory((prev) => [...prev, turn])
    } catch (e) {
      setAskError(e instanceof Error ? e.message : "Failed to get an answer from the coach.")
    } finally {
      setAsking(false)
    }
  }

  const handleClearHistory = () => {
    clearCoachConversationHistory()
    setHistory([])
  }

  if (library === null) {
    return <div className="p-6 text-sm text-muted-foreground">Loading coach materials…</div>
  }

  const groundedPrompt = matches === null ? null : buildGroundedCoachPrompt(question, matches)

  return (
    <PanelShell
      title="Coach Materials"
      description="Upload lecture transcripts, camp materials, instructional documents, and practice-round recordings to ground the team coach AI in your own teaching materials."
    >
      <p className="-mt-3 text-xs text-muted-foreground">
        {synced
          ? "Materials and their edit history are synced to your account."
          : "Sign in to sync materials and their edit history across devices."}
      </p>

      <div className="rounded-lg border border-border p-4 space-y-4">
        <div className="flex flex-wrap gap-4">
          <div className="space-y-1.5">
            <Label htmlFor="coach-material-kind">Kind</Label>
            <Select
              value={form.kind}
              onValueChange={(value) => setForm((prev) => ({ ...prev, kind: value as CoachMaterialKind }))}
            >
              <SelectTrigger id="coach-material-kind" className="w-56">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {KIND_OPTIONS.map((kind) => (
                  <SelectItem key={kind} value={kind}>
                    {KIND_LABELS[kind]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="coach-material-title">Title</Label>
            <Input
              id="coach-material-title"
              value={form.title}
              onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))}
              placeholder="Topicality Basics"
              className="max-w-xs"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="coach-material-topic">Topic (optional)</Label>
            <Input
              id="coach-material-topic"
              value={form.topic}
              onChange={(e) => setForm((prev) => ({ ...prev, topic: e.target.value }))}
              placeholder="T"
              className="max-w-xs"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="coach-material-tags">Tags (comma-separated)</Label>
            <Input
              id="coach-material-tags"
              value={form.tags}
              onChange={(e) => setForm((prev) => ({ ...prev, tags: e.target.value }))}
              placeholder="theory, case"
              className="max-w-xs"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor="coach-material-text">Material text</Label>
            <div className="flex items-center gap-2">
              {dictation.isSupported ? (
                <Button
                  type="button"
                  size="sm"
                  variant={dictation.isListening ? "destructive" : "outline"}
                  onClick={dictation.isListening ? dictation.stop : dictation.start}
                >
                  {dictation.isListening ? "Stop recording" : "🎤 Record"}
                </Button>
              ) : (
                <span className="text-xs text-muted-foreground">
                  Microphone dictation isn't supported in this browser.
                </span>
              )}
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
              >
                {uploading ? "Reading file…" : "Upload a document"}
              </Button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".docx,.txt,.md,.markdown"
                onChange={handleFileUpload}
                className="hidden"
              />
            </div>
          </div>
          <Textarea
            id="coach-material-text"
            value={form.text}
            onChange={(e) => setForm((prev) => ({ ...prev, text: e.target.value }))}
            placeholder="Paste the lecture transcript, handout, or notes here, upload a .docx/.txt/.md file, or click Record to dictate it…"
            className="min-h-32"
          />
          {dictation.isListening && (
            <p className="text-xs text-muted-foreground">Listening… speak now.</p>
          )}
          {dictation.error && <p className="text-sm text-destructive">{dictation.error}</p>}
          {uploadError && <p className="text-sm text-destructive">{uploadError}</p>}
        </div>

        {error && <p className="text-sm text-destructive">{error}</p>}

        <div className="flex items-center gap-2">
          <Button onClick={handleSave}>{editingId ? "Save changes" : "Add material"}</Button>
          {editingId && (
            <Button type="button" variant="ghost" onClick={handleCancelEdit}>
              Cancel edit
            </Button>
          )}
        </div>
      </div>

      {pendingMaterials.length > 0 && (
        <PanelSection
          title={`Pending review (${pendingMaterials.length})`}
          description={`These materials won't ground "Ask the coach" answers until approved.`}
          className="rounded-lg border border-border p-4"
        >
          <div className="space-y-1.5 max-w-xs">
            <Label htmlFor="coach-material-reviewer">Reviewer name</Label>
            <Input
              id="coach-material-reviewer"
              value={reviewerName}
              onChange={(e) => setReviewerName(e.target.value)}
              placeholder="Your name"
            />
          </div>
          {reviewError && <p className="text-sm text-destructive">{reviewError}</p>}

          <div className="space-y-2">
            {pendingMaterials.map((material) => (
              <div
                key={material.id}
                ref={isLinkedRow(material, true) ? linkedRef : undefined}
                data-linked={isLinkedRow(material, true) || undefined}
                aria-current={isLinkedRow(material, true) ? "true" : undefined}
                className={`rounded-md border px-3 py-2 space-y-2 ${isLinkedRow(material, true) ? "border-primary ring-2 ring-primary/30" : "border-border"}`}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium text-foreground">{material.title}</span>
                  <Badge variant="outline">{KIND_LABELS[material.kind]}</Badge>
                </div>
                <p className="text-xs text-muted-foreground">{material.text.slice(0, 160)}</p>
                <div className="flex flex-wrap items-center gap-2">
                  <Input
                    value={rejectReasons[material.id] ?? ""}
                    onChange={(e) =>
                      setRejectReasons((prev) => ({ ...prev, [material.id]: e.target.value }))
                    }
                    placeholder="Rejection reason (optional)"
                    className="max-w-xs"
                  />
                  <Button size="sm" onClick={() => handleApprove(material.id)}>
                    Approve
                  </Button>
                  <Button size="sm" variant="destructive" onClick={() => handleReject(material.id)}>
                    Reject
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </PanelSection>
      )}

      {totalUnfiltered > 0 && (
        <div className="flex flex-wrap items-end gap-2">
          <div className="space-y-1.5 flex-1 min-w-[16rem]">
            <Label htmlFor="coach-material-search">Search materials</Label>
            <Input
              id="coach-material-search"
              value={filterQuery}
              onChange={(e) => setFilterQuery(e.target.value)}
              placeholder="Search by title, topic, tag, or text…"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="coach-material-tag-filter">Tag</Label>
            <Select value={filterTag || "__all__"} onValueChange={(value) => setFilterTag(value === "__all__" ? "" : value)}>
              <SelectTrigger id="coach-material-tag-filter" className="w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__">All tags</SelectItem>
                {allTags.map((tag) => (
                  <SelectItem key={tag} value={tag}>
                    {tag}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {(filterQuery || filterTag) && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                setFilterQuery("")
                setFilterTag("")
              }}
            >
              Clear filters
            </Button>
          )}
        </div>
      )}

      {(linkedPending || linkedMissing) && (
        <p
          role="status"
          className="rounded-md border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground"
        >
          {linkedPending
            ? "Looking for the linked material in your account…"
            : synced
              ? "The linked material isn't on this device or in your account. It may have been removed."
              : "The linked material isn't on this device, and your account couldn't be checked (signed out or offline)."}
        </p>
      )}
      {linkedOnDevice && !linkedShown && (
        <p
          role="status"
          className="rounded-md border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground"
        >
          The linked material is hidden by the search or tag filter. Clear the filters to see it.
        </p>
      )}

      {failedDeleteCount > 0 && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive"
        >
          <span>
            {failedDeleteCount === 1
              ? "1 deleted material couldn't be removed from your account."
              : `${failedDeleteCount} deleted materials couldn't be removed from your account.`}{" "}
            We&apos;ll try again the next time you open this page.
          </span>
          <span className="flex gap-1">
            <Button type="button" variant="outline" size="sm" onClick={retryFailedDeletes}>
              Try again
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={dismissFailedDeletes}>
              Dismiss
            </Button>
          </span>
        </div>
      )}

      {library.totalMaterials === 0 ? (
        totalUnfiltered === 0 ? (
          <EmptyState title="No coach materials uploaded yet." message="Add one above to see it here." />
        ) : (
          <EmptyState title="No materials match this search/tag filter." />
        )
      ) : (
        <div className="space-y-4">
          {library.groups.map((group) => (
            <div key={group.kind} className="space-y-2">
              <h2 className="text-sm font-medium text-foreground">{KIND_LABELS[group.kind]}</h2>
              <div className="space-y-2">
                {group.materials.map((material) => (
                  <div
                    key={material.id}
                    ref={isLinkedRow(material, false) ? linkedRef : undefined}
                    data-linked={isLinkedRow(material, false) || undefined}
                    aria-current={isLinkedRow(material, false) ? "true" : undefined}
                    className={`rounded-md border px-3 py-2 ${isLinkedRow(material, false) ? "border-primary ring-2 ring-primary/30" : "border-border"}`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-medium text-foreground">{material.title}</span>
                          <Badge variant={STATUS_BADGE_VARIANT[material.status ?? "approved"]}>
                            {COACH_MATERIAL_STATUS_LABELS[material.status ?? "approved"]}
                          </Badge>
                          {material.topic && <Badge variant="outline">{material.topic}</Badge>}
                          {material.tags.map((tag) => (
                            <Badge key={tag} variant="secondary">
                              {tag}
                            </Badge>
                          ))}
                        </div>
                        <p className="text-xs text-muted-foreground">{material.text.slice(0, 160)}</p>
                        {material.status === "rejected" && material.reviewNote && (
                          <p className="text-xs text-destructive">Rejected: {material.reviewNote}</p>
                        )}
                      </div>
                      <div className="flex items-center gap-1">
                        <Button size="sm" variant="ghost" onClick={() => handleToggleHistory(material.id)}>
                          {historyOpenId === material.id ? "Hide history" : "History"}
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => handleEdit(material)}>
                          Edit
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => handleDelete(material.id)}>
                          Delete
                        </Button>
                      </div>
                    </div>

                    {historyOpenId === material.id && (
                      <div className="mt-2 space-y-2 border-t border-border pt-2">
                        {versions.length === 0 ? (
                          <p className="text-xs text-muted-foreground">
                            No prior versions — this material hasn't been edited yet.
                          </p>
                        ) : (
                          versions.map((version) => (
                            <div
                              key={version.id}
                              className="flex flex-wrap items-start justify-between gap-2 rounded-md bg-muted/30 px-2 py-1.5"
                            >
                              <div className="space-y-0.5">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-xs font-medium text-foreground">{version.title}</span>
                                  <span className="text-xs text-muted-foreground">
                                    Replaced {new Date(version.replacedAt).toLocaleString()}
                                  </span>
                                </div>
                                <p className="text-xs text-muted-foreground">{version.text.slice(0, 120)}</p>
                              </div>
                              <Button size="sm" variant="outline" onClick={() => handleRestore(version)}>
                                Restore this version
                              </Button>
                            </div>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      <PanelSection
        title="Ask the coach"
        description="Ask a question and the team coach AI answers strictly from your grounding materials — or say so if they don't cover it. Follow-up questions build on the conversation below."
        className="rounded-lg border border-border p-4"
        actions={
          history.length > 0 ? (
            <Button type="button" size="sm" variant="ghost" onClick={handleClearHistory}>
              Clear conversation
            </Button>
          ) : undefined
        }
      >
        {history.length > 0 && (
          <div className="space-y-2">
            <Label>Conversation</Label>
            <div className="max-h-64 space-y-2 overflow-y-auto">
              {history.map((turn) => (
                <div key={turn.id} className="rounded-md border border-border px-3 py-2 text-sm">
                  <p className="font-medium text-foreground">
                    {turn.question}
                    {turn.personaId && resolveCoachPersona(turn.personaId).id !== DEFAULT_COACH_PERSONA_ID && (
                      <Badge variant="secondary" className="ml-2 align-middle">
                        {resolveCoachPersona(turn.personaId).name} coach
                      </Badge>
                    )}
                  </p>
                  <p className="mt-1 whitespace-pre-wrap text-muted-foreground">{turn.answer}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="space-y-1.5">
          <p id="team-coach-persona-label" className="text-sm font-medium">
            Coaching style
          </p>
          <div role="group" aria-labelledby="team-coach-persona-label" className="flex flex-wrap gap-2">
            {COACH_PERSONAS.map((persona) => (
              <Button
                key={persona.id}
                type="button"
                size="sm"
                variant={persona.id === personaId ? "default" : "outline"}
                aria-pressed={persona.id === personaId}
                onClick={() => handlePickPersona(persona.id)}
              >
                {persona.name}
              </Button>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            {resolveCoachPersona(personaId).description} Every style answers only from your materials.
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-2">
          <div className="space-y-1.5 flex-1 min-w-[16rem]">
            <Label htmlFor="coach-question">Question</Label>
            <Input
              id="coach-question"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="How do I answer a topicality violation?"
            />
          </div>
          <Button variant="outline" onClick={handleAsk}>
            Preview grounded prompt
          </Button>
          <Button onClick={handleGetAnswer} disabled={asking || question.trim().length === 0}>
            {asking ? "Asking…" : "Ask the coach"}
          </Button>
        </div>

        {groundedPrompt && <SummaryText text={groundedPrompt} />}

        {askError && <p className="text-sm text-destructive">{askError}</p>}

        {answer && <SummaryText label="Coach's answer" text={answer} />}
      </PanelSection>
    </PanelShell>
  )
}
