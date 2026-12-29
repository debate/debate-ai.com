/**
 * @fileoverview Outline Filters and Argument Tree View panel — the "(a) a
 * React tree/outline panel in `debate-round` that renders the filtered tree
 * next to (or instead of) `FlowSpreadsheet` and reads/writes through the
 * persistence store" follow-up named under idea #10 ("Outline Filters and
 * Argument Tree View") in TODO.md.
 *
 * Reads every persisted argument tree via `state/argumentTrees.ts`'s
 * `buildArgumentTreesPanelView`, applies each round's persisted
 * `ArgumentTreeFilter` (from `state/argumentTreeFilters.ts`) with the
 * existing `filterArgumentTree`/`flattenArgumentTree` helpers, and renders
 * the filtered outline with speech/side/kind/unanswered-only controls that
 * save the chosen filter back through `saveArgumentTreeFilterSelection`. No
 * new tree-derivation or filtering logic is introduced here.
 *
 * Each round card also has a "Filter presets" row (idea #10's "Save and
 * reuse named filter presets instead of re-picking filters each visit"
 * follow-up, `state/outlineFilterPresets.ts`/`hooks/useOutlineFilterPresets`)
 * — a dropdown of every named preset the signed-in-or-local user has saved,
 * plus a "Save current as preset…" action. Presets are global (not scoped
 * to one round), so the same saved combination can be applied to any
 * round's outline; applying one from a round's own dropdown just writes
 * that round's existing `ArgumentTreeFilter` selection, identically to
 * picking each control by hand.
 *
 * The top-level "Saved filter presets" list (rendered once, above every
 * round card) additionally records which round each preset was *saved*
 * from (`OutlineFilterPreset.roundId`) and makes each preset's name
 * clickable there: clicking one applies it to that origin round and scrolls
 * its card into view, rather than requiring that round's card to already be
 * the one on screen — closing this doc's "doesn't select or scroll to a
 * particular round" Known gap. A preset saved before `roundId` existed, or
 * whose origin round's outline was since cleared, has nothing to jump to
 * (`state/outlineFilterPresetJump.ts#resolvePresetJumpRoundId`), so its name
 * there stays inert; it's still fully usable from any round's own dropdown.
 *
 * A "Generate outline for current round" action reads the round workspace's
 * currently selected flow (`state/store.ts`'s `useFlowStore`, the same
 * mechanism `VulnerabilityChartsPanel`'s "Generate report for current
 * round" action uses) and derives+persists that round's outline via
 * `state/argumentTrees.ts`'s `buildAndSaveArgumentTreeFromCurrentFlow` (which
 * wraps `buildAndSaveArgumentTree`, keying the tree by the flow's own id) —
 * closing this doc's "nothing in the live round-flowing page calls
 * `buildAndSaveArgumentTree` yet" Known gap. No new tree-derivation logic is
 * introduced here.
 *
 * Each round card also has a "Download outline" action — idea #10's
 * "Export the filtered tree to a Speech Document or outline file"
 * follow-up (`flow/argument-tree-export.ts#buildArgumentTreeOutlineText`),
 * exporting exactly the flattened, filtered rows currently rendered for
 * that round as a plain-text outline file, mirroring
 * `PreRoundBriefingsPanel.tsx`'s anchor+Blob download pattern.
 *
 * Each non-heading row in a round whose flow is the round workspace's
 * *currently selected* one also has a "Tag…" action — restoring the only
 * write path for `Box.argumentType`/`authorId`/`evidenceStatus` after PR
 * #498 deleted it (see `packages/platform/debate-help-docs/content/docs/internals/argument-tree-outline.mdx`'s "Known
 * regression" note and `debate-round`'s `flow/argument-tagging.ts` for why
 * this lives here rather than in `debate-flow`'s Handsontable editor).
 * Saving writes the tags onto the flow's underlying `Box` via
 * `setRowsArgumentTags`, pushes the updated flow back through
 * `useFlowStore`, best-effort persists it to the on-device `"flows"` bulk store
 * (mirroring `useFlowEffects.ts#useFlowPersistence`'s own write, which
 * isn't mounted on this route), and regenerates this round's outline via
 * `buildAndSaveArgumentTreeFromCurrentFlow` so the filters immediately see
 * the new tags.
 *
 * Each non-heading row in a taggable round also has a checkbox (idea #10's
 * "checkbox-selection mode … if bulk tagging is worth restoring" follow-up,
 * see `packages/platform/debate-help-docs/content/docs/internals/argument-tree-outline.mdx`'s "Known gaps"). Once at
 * least one row is checked, a "Tag selected…" bulk toolbar appears above the
 * row list; it opens the same dialog (with a blank draft rather than one
 * row's current tags, since a mixed selection has no single "current" value)
 * and, on Save, applies one set of tags to every checked row at once via
 * `debate-round`'s `setRowsArgumentTags`. A "Select all" / "Deselect all"
 * toggle sits next to the round's Download/Clear actions, scoped to the
 * currently filtered, non-heading rows. Selection is cleared whenever the
 * round's filter changes (a prior selection may no longer be visible) and
 * after a successful bulk save.
 *
 * Each heading row in a taggable round also has a "Select section" /
 * "Deselect section" action — the deleted popover's other bulk mode
 * (neighbour-preview/bulk-section tagging: tagging every row under one
 * heading in a single action), restored the same composable way the
 * multi-row checkbox selection above was: rather than tagging the section
 * directly, it folds every argument row currently filtered under that
 * heading into the existing checkbox selection via `debate-round`'s
 * `toggleSectionRowSelection`, so it opens the same "Tag selected…" bulk
 * dialog as a manually-checked selection would. Hidden for a heading with no
 * surviving filtered rows under it (nothing to select).
 *
 * Also live-updates across browser tabs: a `storage`-event listener (see
 * `state/live-update.ts#isArgumentTreePanelLiveUpdateStorageEvent`)
 * refreshes the rendered outlines and per-round filter selections when
 * another tab generates, clears, or tags an outline, or saves/clears a
 * round's filter — closing the "Every other localStorage-backed panel in
 * this repo still has no cross-tab live-update mechanism" Known gap noted in
 * `shared-flow-sync.md`, for this panel.
 *
 * A "Delete all saved outlines" action (mirroring
 * `WordCountRoundsPanel.tsx`'s "Delete all synced history") clears every
 * persisted outline in one shot, plus the per-round filter selections left
 * orphaned by the rounds it removed, behind a `window.confirm` since it is a
 * hard delete in both the local store and the account copy with no undo.
 *
 * A `?outlineRound=<roundId>` deep link (`buildArgumentTreeOpenHref` in
 * `state/argumentTreeLinks.ts`, the link Settings → Saved data → **Argument
 * Tree Outline** → **Manage** puts on each saved outline) outlines that
 * round's card, marks it `aria-current` and scrolls it into view once. The
 * store has no account merge of its own — the shared tool-record sync pulls
 * `argumentTrees` (`useToolRecordPullStatus`) and its write fires the
 * `storage` event this panel already refreshes on — so until that pull has
 * reached the collection, an outline not found yet reads as being looked for
 * in the account; afterwards a `role="status"` note says whether the account
 * was checked. The note shows even when no outlines are saved.
 *
 * @module panels/ArgumentTreePanel
 */

"use client"

import { useEffect, useRef, useState } from "react"
import { X } from "lucide-react"
import { Badge } from "@debate-ai/round/src/ui/primitives/badge"
import { Button } from "@debate-ai/round/src/ui/primitives/button"
import { Input } from "@debate-ai/round/src/ui/primitives/input"
import { Label } from "@debate-ai/round/src/ui/primitives/label"
import { EmptyState, PanelShell } from "@debate-ai/round/src/ui/panels/panel-shell"
import { Switch } from "@debate-ai/round/src/ui/primitives/switch"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@debate-ai/round/src/ui/primitives/select"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@debate-ai/round/src/ui/primitives/dialog"
import { filterArgumentTree, flattenArgumentTree, type ArgumentTreeFilter, type ArgumentTreeNode } from "@debate-ai/round/src/flow/argument-tree"
import {
  formatArgumentTags,
  getRowArgumentTags,
  inferArgumentType,
  listAuthorIdsInFlow,
  setRowsArgumentTags,
  toggleSectionRowSelection,
  type ArgumentTags,
} from "@debate-ai/round/src/flow/argument-tagging"
import { argumentTreeOutlineFilename, buildArgumentTreeOutlineText } from "../flow/argument-tree-export"
import {
  buildAndSaveArgumentTreeFromCurrentFlow,
  buildArgumentTreesPanelView,
  clearArgumentTrees,
  deleteArgumentTree,
  type ArgumentTreeRecord,
} from "@debate-ai/round/src/state/argumentTrees"
import {
  clearArgumentTreeFilterSelections,
  getArgumentTreeFilterSelection,
  saveArgumentTreeFilterSelection,
} from "../state/argumentTreeFilters"
import { useOutlineFilterPresets } from "../hooks/useOutlineFilterPresets"
import { PresetRefusalNotice } from "@debate-ai/round/src/panels/PresetRefusalNotice"
import { resolvePresetJumpRoundId } from "../state/outlineFilterPresetJump"
import type { OutlineFilterPreset } from "@debate-ai/round/src/state/outlineFilterPresets"
import { isArgumentTreePanelLiveUpdateStorageEvent } from "../state/live-update"
import { useLinkedItem } from "../hooks/useLinkedItem"
import { useToolRecordPullStatus } from "../hooks/useToolRecordPullStatus"
import { ARGUMENT_TREE_LINK_PARAM } from "../state/argumentTreeLinks"
import { useFlowStore } from "@debate-ai/round/src/state/store"
import { parseArgumentTreeViewMode, type ArgumentTreeViewMode } from "../flow/argument-map"
import { ArgumentMapView, ArgumentTreeViewSwitcher } from "./argument-map/ArgumentMapView"
import type { Flow } from "@debate-ai/round/src/types/flow"
import { setBulkItem } from "@debate-ai/research-evidence/src/account-sync/bulk-storage"

const NONE_VALUE = "__none__"

const ANY_VALUE = "__any__"

/** Per-viewer convenience: which view (outline list or a map view) the panel last showed. */
const VIEW_MODE_STORAGE_KEY = "argumentTreeViewMode"

function readStoredViewMode(): ArgumentTreeViewMode {
  try {
    return parseArgumentTreeViewMode(localStorage.getItem(VIEW_MODE_STORAGE_KEY))
  } catch {
    return parseArgumentTreeViewMode(null)
  }
}

/** Every distinct `originSpeech`/`lastSpeech` present in a tree's argument rows, in first-seen order. */
function collectSpeeches(record: ArgumentTreeRecord): string[] {
  const speeches: string[] = []
  for (const node of flattenArgumentTree(record.tree)) {
    if (node.isHeading) continue
    for (const speech of [node.originSpeech, node.lastSpeech]) {
      if (speech && !speeches.includes(speech)) speeches.push(speech)
    }
  }
  return speeches
}

/** Every distinct `sideKey` present in a tree's argument rows, in first-seen order. */
function collectSideKeys(record: ArgumentTreeRecord): string[] {
  const keys: string[] = []
  for (const node of flattenArgumentTree(record.tree)) {
    if (node.sideKey && !keys.includes(node.sideKey)) keys.push(node.sideKey)
  }
  return keys
}

/** Every distinct `argumentType` present in a tree's argument rows, in first-seen order. */
function collectArgumentTypes(record: ArgumentTreeRecord): NonNullable<ArgumentTreeFilter["argumentType"]>[] {
  const types: NonNullable<ArgumentTreeFilter["argumentType"]>[] = []
  for (const node of flattenArgumentTree(record.tree)) {
    if (node.argumentType && !types.includes(node.argumentType)) types.push(node.argumentType)
  }
  return types
}

/** Every distinct `authorId` present in a tree's argument rows, in first-seen order. */
function collectAuthorIds(record: ArgumentTreeRecord): string[] {
  const authorIds: string[] = []
  for (const node of flattenArgumentTree(record.tree)) {
    if (node.authorId && !authorIds.includes(node.authorId)) authorIds.push(node.authorId)
  }
  return authorIds
}

/**
 * Renders the Outline Filters and Argument Tree View panel: every persisted
 * `ArgumentTreeRecord`, one card per round, with speech/side/kind/
 * unanswered-only filter controls (persisted per round) and a "Clear"
 * action.
 *
 * Reads localStorage on mount only (client-side), so it renders a loading
 * state during SSR/hydration rather than throwing.
 */
export function ArgumentTreePanel() {
  const [records, setRecords] = useState<ArgumentTreeRecord[] | null>(null)
  const [filters, setFilters] = useState<Record<string, ArgumentTreeFilter>>({})
  const [mounted, setMounted] = useState(false)
  const { presets, addPreset, removePreset, refusals, dismissRefusals } = useOutlineFilterPresets()
  const [presetNameDrafts, setPresetNameDrafts] = useState<Record<string, string>>({})
  const [presetErrors, setPresetErrors] = useState<Record<string, string>>({})
  const [taggingTarget, setTaggingTarget] = useState<{
    roundId: string
    rowIndexes: number[]
    content: string | null
  } | null>(null)
  const [tagDraft, setTagDraft] = useState<ArgumentTags>({})
  const [selectedRows, setSelectedRows] = useState<Record<string, number[]>>({})
  const roundCardRefs = useRef<Record<string, HTMLDivElement | null>>({})
  const outlinesPull = useToolRecordPullStatus("argumentTrees")
  const linkedOutline = useLinkedItem<HTMLDivElement>(
    ARGUMENT_TREE_LINK_PARAM,
    records === null ? null : records.map((record) => record.roundId),
    outlinesPull !== "pending",
  )
  const [viewMode, setViewMode] = useState<ArgumentTreeViewMode>("tree")

  useEffect(() => {
    setViewMode(readStoredViewMode())
  }, [])

  const changeViewMode = (mode: ArgumentTreeViewMode) => {
    setViewMode(mode)
    try {
      localStorage.setItem(VIEW_MODE_STORAGE_KEY, mode)
    } catch {
      // Storage unavailable (private window, blocked site data) — the choice just isn't remembered.
    }
  }

  const flows = useFlowStore((state) => state.flows)
  const selected = useFlowStore((state) => state.selected)
  const currentFlow = mounted ? flows[selected] : undefined

  /** Re-reads every persisted outline and each one's saved filter selection, mirroring the initial-mount read below. */
  const refreshAll = () => {
    const view = buildArgumentTreesPanelView()
    setRecords(view)
    setFilters(
      Object.fromEntries(
        view.map((record) => [record.roundId, getArgumentTreeFilterSelection(record.roundId)?.filter ?? {}]),
      ),
    )
  }

  useEffect(() => {
    setMounted(true)
    refreshAll()
  }, [])

  /**
   * Live-update this panel when another browser tab generates, clears, or
   * tags an outline, or saves/clears a round's filter — a `storage` event
   * never fires in the tab that made the write, only in other same-origin
   * tabs.
   */
  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (!isArgumentTreePanelLiveUpdateStorageEvent(event)) return
      refreshAll()
    }
    window.addEventListener("storage", handleStorage)
    return () => window.removeEventListener("storage", handleStorage)
  }, [])

  const refresh = () => setRecords(buildArgumentTreesPanelView())

  /** A prior row selection may no longer be visible once the filter narrows or widens which rows are on screen. */
  const clearSelection = (roundId: string) => setSelectedRows((prev) => ({ ...prev, [roundId]: [] }))

  const updateFilter = (roundId: string, update: Partial<ArgumentTreeFilter>) => {
    const filter: ArgumentTreeFilter = { ...filters[roundId], ...update }
    setFilters((prev) => ({ ...prev, [roundId]: filter }))
    saveArgumentTreeFilterSelection({ roundId, filter })
    clearSelection(roundId)
  }

  /** Applies a saved preset's filter combination wholesale, replacing (not merging into) the round's current filter — so a field the preset leaves unset is cleared, matching what re-picking every control by hand would produce. */
  const applyPreset = (roundId: string, filter: ArgumentTreeFilter) => {
    setFilters((prev) => ({ ...prev, [roundId]: filter }))
    saveArgumentTreeFilterSelection({ roundId, filter })
    clearSelection(roundId)
  }

  const handleSavePreset = (roundId: string) => {
    const name = (presetNameDrafts[roundId] ?? "").trim()
    if (!name) {
      setPresetErrors((prev) => ({ ...prev, [roundId]: "Enter a name for this preset." }))
      return
    }
    if (!addPreset(name, filters[roundId] ?? {}, roundId)) {
      setPresetErrors((prev) => ({
        ...prev,
        [roundId]: `A preset named "${name}" already exists, or the preset limit has been reached.`,
      }))
      return
    }
    setPresetErrors((prev) => ({ ...prev, [roundId]: "" }))
    setPresetNameDrafts((prev) => ({ ...prev, [roundId]: "" }))
  }

  /**
   * Applies a preset from the global "Saved filter presets" list: unlike a
   * round's own dropdown (always the round already on screen), this jumps
   * to the preset's origin round when one is still resolvable, so a preset
   * saved from a round that isn't currently in view is still reachable.
   * A no-op when there's nothing to jump to (see `resolvePresetJumpRoundId`).
   */
  const applyPresetGlobally = (preset: OutlineFilterPreset) => {
    const targetRoundId = resolvePresetJumpRoundId(preset, (records ?? []).map((record) => record.roundId))
    if (!targetRoundId) return
    applyPreset(targetRoundId, preset.filter)
    roundCardRefs.current[targetRoundId]?.scrollIntoView({ behavior: "smooth", block: "start" })
  }

  const handleGenerate = () => {
    if (!currentFlow) return
    buildAndSaveArgumentTreeFromCurrentFlow(currentFlow)
    refresh()
  }

  const handleClear = (roundId: string) => {
    deleteArgumentTree(roundId)
    clearSelection(roundId)
    refresh()
  }

  /**
   * Deletes every persisted outline at once, plus any per-round filter
   * selection left orphaned by the round it belonged to. Confirmed first:
   * this is a hard delete in both the local store and the account copy, with
   * no undo and no per-round recovery.
   */
  const handleClearAll = () => {
    const total = records?.length ?? 0
    if (total === 0) return
    if (!window.confirm(`Delete all ${total} saved outline${total === 1 ? "" : "s"}? This can't be undone.`)) return
    const removedRoundIds = clearArgumentTrees()
    const remainingRoundIds = (records ?? [])
      .map((record) => record.roundId)
      .filter((roundId) => !removedRoundIds.includes(roundId))
    clearArgumentTreeFilterSelections(remainingRoundIds)
    roundCardRefs.current = {}
    setSelectedRows({})
    refreshAll()
  }

  /** Mirrors `PreRoundBriefingsPanel.tsx`'s anchor+Blob download pattern. */
  const handleDownload = (roundId: string, filtered: ArgumentTreeNode[]) => {
    const text = buildArgumentTreeOutlineText(filtered, roundId)
    const blob = new Blob([text], { type: "text/plain" })
    const url = URL.createObjectURL(blob)

    const link = document.createElement("a")
    link.href = url
    link.download = argumentTreeOutlineFilename(roundId)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }

  /** True when `roundId` is the round workspace's currently selected flow — the only flow this panel can write tags onto. */
  const canTagRound = (roundId: string) => !!currentFlow && String(currentFlow.id) === roundId

  const openTagDialog = (roundId: string, node: ArgumentTreeNode) => {
    if (!canTagRound(roundId) || !currentFlow) return
    setTagDraft(getRowArgumentTags(currentFlow, node.rowIndex))
    setTaggingTarget({ roundId, rowIndexes: [node.rowIndex], content: node.content })
  }

  /** Opens the tag dialog for every currently checked row in `roundId` at once, with a blank draft since a mixed selection has no single "current" value to prefill. */
  const openBulkTagDialog = (roundId: string) => {
    if (!canTagRound(roundId) || !currentFlow) return
    const rowIndexes = selectedRows[roundId] ?? []
    if (rowIndexes.length === 0) return
    setTagDraft({})
    setTaggingTarget({ roundId, rowIndexes, content: null })
  }

  const closeTagDialog = () => setTaggingTarget(null)

  const toggleRowSelected = (roundId: string, rowIndex: number) => {
    setSelectedRows((prev) => {
      const current = prev[roundId] ?? []
      const next = current.includes(rowIndex)
        ? current.filter((existing) => existing !== rowIndex)
        : [...current, rowIndex]
      return { ...prev, [roundId]: next }
    })
  }

  const toggleSelectAllForRound = (roundId: string, rowIndexes: number[]) => {
    setSelectedRows((prev) => {
      const current = prev[roundId] ?? []
      const allSelected = rowIndexes.length > 0 && rowIndexes.every((index) => current.includes(index))
      return { ...prev, [roundId]: allSelected ? [] : rowIndexes }
    })
  }

  /** Folds a heading's section of rows into the round's existing checkbox selection instead of replacing it (unlike "Select all"/"Deselect all" above, which always applies to every filtered row). */
  const toggleSectionSelected = (roundId: string, sectionRowIndexes: number[]) => {
    setSelectedRows((prev) => ({
      ...prev,
      [roundId]: toggleSectionRowSelection(prev[roundId] ?? [], sectionRowIndexes),
    }))
  }

  /** Best-effort mirror of `useFlowEffects.ts#useFlowPersistence`'s write, which isn't mounted on this route. */
  const persistFlows = (updatedFlows: Flow[]) => {
    setBulkItem("flows", JSON.stringify(updatedFlows))
  }

  const handleSaveTags = () => {
    if (!taggingTarget || !currentFlow) return
    const updatedFlow = setRowsArgumentTags(currentFlow, taggingTarget.rowIndexes, tagDraft)
    const updatedFlows = flows.map((flow, index) => (index === selected ? updatedFlow : flow))
    useFlowStore.getState().setFlows(updatedFlows)
    persistFlows(updatedFlows)
    buildAndSaveArgumentTreeFromCurrentFlow(updatedFlow)
    clearSelection(taggingTarget.roundId)
    refresh()
    closeTagDialog()
  }

  const isBulkTagging = (taggingTarget?.rowIndexes.length ?? 0) > 1

  const suggestedArgumentType =
    taggingTarget?.content != null && inferArgumentType(taggingTarget.content) !== tagDraft.argumentType
      ? inferArgumentType(taggingTarget.content)
      : undefined

  if (records === null) {
    return <div className="p-6 text-sm text-muted-foreground">Loading argument outlines…</div>
  }

  return (
    <PanelShell
      title="Outline Filters and Argument Tree"
      description="A filterable outline of each round's flow, grouped under its headings — filter by speech, side, unanswered status, or heading-vs-argument kind."
    >
      <div className="rounded-lg border border-border p-4 space-y-3">
        <div>
          <Label className="text-sm font-medium text-foreground">Generate outline for current round</Label>
          <p className="text-xs text-muted-foreground">
            Uses the round workspace's currently selected flow.
          </p>
        </div>
        <Button size="sm" disabled={!currentFlow} onClick={handleGenerate}>
          Generate outline
        </Button>
        {!currentFlow && (
          <p className="text-sm text-muted-foreground">
            Select a round's flow in the round workspace to generate an outline for it.
          </p>
        )}
      </div>

      <PresetRefusalNotice refusals={refusals} onDismiss={dismissRefusals} />

      {presets.length > 0 && (
        <div className="rounded-lg border border-border p-4 space-y-2">
          <Label className="text-sm font-medium text-foreground">Saved filter presets</Label>
          <p className="text-xs text-muted-foreground">
            Apply one from any round's "Filter presets" row below, or remove it here.
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            {presets.map((preset) => {
              const jumpTargetRoundId = resolvePresetJumpRoundId(
                preset,
                (records ?? []).map((record) => record.roundId),
              )
              return (
                <Badge key={preset.name} variant="outline" className="gap-1 pr-1">
                  <button
                    type="button"
                    disabled={jumpTargetRoundId === null}
                    className="disabled:cursor-default disabled:opacity-70 enabled:hover:underline enabled:underline-offset-2"
                    title={
                      jumpTargetRoundId !== null
                        ? `Apply "${preset.name}" and jump to Round ${jumpTargetRoundId}`
                        : `Apply "${preset.name}" from a round's own "Filter presets" list below.`
                    }
                    onClick={() => applyPresetGlobally(preset)}
                  >
                    {preset.name}
                  </button>
                  <button
                    type="button"
                    aria-label={`Remove the ${preset.name} filter preset`}
                    className="ml-1 rounded-sm hover:bg-muted"
                    onClick={() => removePreset(preset.name)}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </Badge>
              )
            })}
          </div>
        </div>
      )}

      {records.length > 0 && (
        <div className="flex justify-end">
          <Button size="sm" variant="ghost" onClick={handleClearAll}>
            Delete all saved outlines
          </Button>
        </div>
      )}

      {(linkedOutline.pending || linkedOutline.missing) && (
        <p
          role="status"
          className="rounded-md border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground"
        >
          {linkedOutline.pending
            ? `Looking for the outline of Round ${linkedOutline.linkedId} in your account…`
            : outlinesPull === "checked"
              ? `The outline of Round ${linkedOutline.linkedId} isn't on this device or in your account. It may have been cleared — generate it again from the round's flow above.`
              : `The outline of Round ${linkedOutline.linkedId} isn't on this device, and your account couldn't be checked (signed out or offline).`}
        </p>
      )}

      {records.length === 0 && (
        <EmptyState
          title="No argument outlines yet."
          message="An outline fills in once a round's flow is derived into a tree and saved."
        />
      )}
      {records.map((record) => {
        const filter = filters[record.roundId] ?? {}
        const speeches = collectSpeeches(record)
        const sideKeys = collectSideKeys(record)
        const argumentTypes = collectArgumentTypes(record)
        const authorIds = collectAuthorIds(record)
        const filteredTree = filterArgumentTree(record.tree, filter)
        const filtered = flattenArgumentTree(filteredTree)
        const taggableRowIndexes = filtered.filter((node) => !node.isHeading).map((node) => node.rowIndex)
        const selectedForRound = selectedRows[record.roundId] ?? []
        const allTaggableSelected =
          taggableRowIndexes.length > 0 && taggableRowIndexes.every((index) => selectedForRound.includes(index))
        /** Every heading's own surviving filtered argument rows, keyed by the heading node's id — "select all rows under this heading" needs just this heading's rows, not the whole round's. */
        const sectionRowIndexesByHeadingId = new Map<string, number[]>(
          filteredTree
            .filter((node) => node.isHeading)
            .map((node) => [node.id, node.children.filter((child) => !child.isHeading).map((child) => child.rowIndex)]),
        )

        const isLinked = record.roundId === linkedOutline.linkedId

        return (
          <div
            key={record.roundId}
            ref={(el) => {
              roundCardRefs.current[record.roundId] = el
              if (isLinked) linkedOutline.ref.current = el
            }}
            data-linked={isLinked || undefined}
            aria-current={isLinked ? "true" : undefined}
            className={`rounded-lg border p-4 space-y-3 ${isLinked ? "border-primary ring-2 ring-primary/30" : "border-border"}`}
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-foreground">Round {record.roundId}</h2>
              <div className="flex items-center gap-2">
                {canTagRound(record.roundId) && taggableRowIndexes.length > 0 && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => toggleSelectAllForRound(record.roundId, taggableRowIndexes)}
                  >
                    {allTaggableSelected ? "Deselect all" : "Select all"}
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="outline"
                  disabled={filtered.length === 0}
                  onClick={() => handleDownload(record.roundId, filtered)}
                >
                  Download outline
                </Button>
                <Button size="sm" variant="ghost" onClick={() => handleClear(record.roundId)}>
                  Clear
                </Button>
              </div>
            </div>

            {selectedForRound.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 rounded-md border border-dashed border-primary/40 bg-primary/5 p-2 text-sm">
                <span className="text-foreground">{selectedForRound.length} selected</span>
                <Button size="sm" onClick={() => openBulkTagDialog(record.roundId)}>
                  Tag selected…
                </Button>
                <Button size="sm" variant="ghost" onClick={() => clearSelection(record.roundId)}>
                  Clear selection
                </Button>
              </div>
            )}

            <div className="flex flex-wrap items-end gap-2 rounded-md border border-dashed border-border bg-muted/30 p-2">
              <div className="space-y-1.5">
                <Label htmlFor={`preset-apply-${record.roundId}`} className="text-xs">
                  Filter presets
                </Label>
                <Select
                  value={ANY_VALUE}
                  onValueChange={(value) => {
                    if (value === ANY_VALUE) return
                    const preset = presets.find((entry) => entry.name === value)
                    if (preset) applyPreset(record.roundId, preset.filter)
                  }}
                >
                  <SelectTrigger id={`preset-apply-${record.roundId}`} className="h-8 w-52 text-xs">
                    <SelectValue placeholder="Apply a saved preset…" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ANY_VALUE}>Apply a saved preset…</SelectItem>
                    {presets.map((preset) => (
                      <SelectItem key={preset.name} value={preset.name}>
                        {preset.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={`preset-name-${record.roundId}`} className="text-xs">
                  Save current filter as…
                </Label>
                <div className="flex gap-1.5">
                  <Input
                    id={`preset-name-${record.roundId}`}
                    value={presetNameDrafts[record.roundId] ?? ""}
                    onChange={(e) =>
                      setPresetNameDrafts((prev) => ({ ...prev, [record.roundId]: e.target.value }))
                    }
                    placeholder="Preset name"
                    className="h-8 w-40 text-xs"
                  />
                  <Button size="sm" variant="outline" onClick={() => handleSavePreset(record.roundId)}>
                    Save preset
                  </Button>
                </div>
              </div>
              {presetErrors[record.roundId] && (
                <p className="w-full text-xs text-destructive">{presetErrors[record.roundId]}</p>
              )}
            </div>

            <div className="flex flex-wrap items-end gap-3">
              <div className="space-y-1.5">
                <Label htmlFor={`kind-${record.roundId}`}>Kind</Label>
                <Select
                  value={filter.kind ?? ANY_VALUE}
                  onValueChange={(value) =>
                    updateFilter(record.roundId, { kind: value === ANY_VALUE ? undefined : (value as "heading" | "argument") })
                  }
                >
                  <SelectTrigger id={`kind-${record.roundId}`} className="w-40">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ANY_VALUE}>All</SelectItem>
                    <SelectItem value="heading">Headings only</SelectItem>
                    <SelectItem value="argument">Arguments only</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor={`side-${record.roundId}`}>Side</Label>
                <Select
                  value={filter.sideKey ?? ANY_VALUE}
                  onValueChange={(value) =>
                    updateFilter(record.roundId, { sideKey: value === ANY_VALUE ? undefined : value })
                  }
                >
                  <SelectTrigger id={`side-${record.roundId}`} className="w-32">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ANY_VALUE}>Any side</SelectItem>
                    {sideKeys.map((key) => (
                      <SelectItem key={key} value={key}>
                        {key}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor={`speech-${record.roundId}`}>Speech</Label>
                <Select
                  value={filter.speech ?? ANY_VALUE}
                  onValueChange={(value) =>
                    updateFilter(record.roundId, { speech: value === ANY_VALUE ? undefined : value })
                  }
                >
                  <SelectTrigger id={`speech-${record.roundId}`} className="w-32">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ANY_VALUE}>Any speech</SelectItem>
                    {speeches.map((speech) => (
                      <SelectItem key={speech} value={speech}>
                        {speech}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor={`argument-type-${record.roundId}`}>Argument type</Label>
                <Select
                  value={filter.argumentType ?? ANY_VALUE}
                  onValueChange={(value) =>
                    updateFilter(record.roundId, {
                      argumentType:
                        value === ANY_VALUE ? undefined : (value as NonNullable<ArgumentTreeFilter["argumentType"]>),
                    })
                  }
                >
                  <SelectTrigger id={`argument-type-${record.roundId}`} className="w-36">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ANY_VALUE}>Any type</SelectItem>
                    {argumentTypes.map((type) => (
                      <SelectItem key={type} value={type}>
                        {type}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor={`contributor-${record.roundId}`}>Contributor</Label>
                <Select
                  value={filter.authorId ?? ANY_VALUE}
                  onValueChange={(value) =>
                    updateFilter(record.roundId, { authorId: value === ANY_VALUE ? undefined : value })
                  }
                >
                  <SelectTrigger id={`contributor-${record.roundId}`} className="w-36">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ANY_VALUE}>Any contributor</SelectItem>
                    {authorIds.map((authorId) => (
                      <SelectItem key={authorId} value={authorId}>
                        {authorId}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor={`evidence-status-${record.roundId}`}>Evidence status</Label>
                <Select
                  value={filter.evidenceStatus ?? ANY_VALUE}
                  onValueChange={(value) =>
                    updateFilter(record.roundId, {
                      evidenceStatus:
                        value === ANY_VALUE ? undefined : (value as NonNullable<ArgumentTreeFilter["evidenceStatus"]>),
                    })
                  }
                >
                  <SelectTrigger id={`evidence-status-${record.roundId}`} className="w-36">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ANY_VALUE}>Any status</SelectItem>
                    <SelectItem value="cited">cited</SelectItem>
                    <SelectItem value="contested">contested</SelectItem>
                    <SelectItem value="unverified">unverified</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <label className="flex items-center gap-2 pb-1.5 text-sm text-foreground">
                <Switch
                  checked={filter.onlyUnanswered ?? false}
                  onCheckedChange={(checked) =>
                    updateFilter(record.roundId, { onlyUnanswered: checked === true })
                  }
                />
                Unanswered only
              </label>
            </div>

            <div className="flex justify-center">
              <ArgumentTreeViewSwitcher mode={viewMode} onChange={changeViewMode} />
            </div>

            {viewMode !== "outline" ? (
              <ArgumentMapView tree={filteredTree} rootLabel={`Round ${record.roundId}`} mode={viewMode} />
            ) : filtered.length === 0 ? (
              <p className="text-sm text-muted-foreground">No rows match the current filter.</p>
            ) : (
              <div className="space-y-1">
                {filtered.map((node) => {
                  const sectionRowIndexes = node.isHeading ? sectionRowIndexesByHeadingId.get(node.id) ?? [] : []
                  const sectionAllSelected =
                    sectionRowIndexes.length > 0 && sectionRowIndexes.every((index) => selectedForRound.includes(index))
                  return (
                  <div
                    key={node.id}
                    className="flex items-start gap-2 rounded-md border border-border px-3 py-1.5 text-sm"
                    style={{ marginLeft: node.isHeading ? 0 : 16 }}
                  >
                    {!node.isHeading && (
                      <input
                        type="checkbox"
                        className="mt-1 h-3.5 w-3.5 shrink-0"
                        checked={selectedForRound.includes(node.rowIndex)}
                        disabled={!canTagRound(record.roundId)}
                        aria-label={`Select "${node.content}" for bulk tagging`}
                        onChange={() => toggleRowSelected(record.roundId, node.rowIndex)}
                      />
                    )}
                    {node.isHeading ? (
                      <Badge variant="secondary" className="whitespace-nowrap">
                        Heading
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="whitespace-nowrap">
                        {node.originSpeech}
                      </Badge>
                    )}
                    {node.argumentType && (
                      <Badge variant="secondary" className="whitespace-nowrap">
                        {node.argumentType}
                      </Badge>
                    )}
                    <span className={node.isHeading ? "font-semibold text-foreground" : "text-foreground"}>
                      {node.content}
                    </span>
                    {node.authorId && (
                      <span className="whitespace-nowrap text-xs text-muted-foreground">{node.authorId}</span>
                    )}
                    {node.evidenceStatus && (
                      <Badge
                        variant={node.evidenceStatus === "contested" ? "destructive" : "outline"}
                        className="whitespace-nowrap"
                      >
                        {node.evidenceStatus}
                      </Badge>
                    )}
                    {node.isUnanswered && (
                      <Badge variant="destructive" className="ml-auto whitespace-nowrap">
                        Unanswered
                      </Badge>
                    )}
                    {!node.isHeading && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className={`h-6 px-2 text-xs ${node.isUnanswered ? "" : "ml-auto"}`}
                        disabled={!canTagRound(record.roundId)}
                        title={
                          canTagRound(record.roundId)
                            ? undefined
                            : "Select this round's flow in the round workspace to tag it."
                        }
                        onClick={() => openTagDialog(record.roundId, node)}
                      >
                        {(() => {
                          const label = formatArgumentTags({
                            argumentType: node.argumentType,
                            authorId: node.authorId,
                            evidenceStatus: node.evidenceStatus,
                          })
                          return label ? `Tag… (${label})` : "Tag…"
                        })()}
                      </Button>
                    )}
                    {node.isHeading && canTagRound(record.roundId) && sectionRowIndexes.length > 0 && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="ml-auto h-6 px-2 text-xs"
                        onClick={() => toggleSectionSelected(record.roundId, sectionRowIndexes)}
                      >
                        {sectionAllSelected ? "Deselect section" : "Select section"}
                      </Button>
                    )}
                  </div>
                  )
                })}
              </div>
            )}
          </div>
        )
      })}

      <Dialog open={taggingTarget !== null} onOpenChange={(open) => !open && closeTagDialog()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{isBulkTagging ? `Tag ${taggingTarget?.rowIndexes.length} Arguments` : "Tag Argument"}</DialogTitle>
            <DialogDescription>
              {isBulkTagging
                ? "Applies to every selected row. Leaving a field as None clears it on all of them."
                : taggingTarget?.content}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="tag-argument-type">Argument type</Label>
              <Select
                value={tagDraft.argumentType ?? NONE_VALUE}
                onValueChange={(value) =>
                  setTagDraft((prev) => ({
                    ...prev,
                    argumentType: value === NONE_VALUE ? undefined : (value as ArgumentTags["argumentType"]),
                  }))
                }
              >
                <SelectTrigger id="tag-argument-type" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE_VALUE}>None</SelectItem>
                  <SelectItem value="contention">contention</SelectItem>
                  <SelectItem value="link">link</SelectItem>
                  <SelectItem value="impact">impact</SelectItem>
                  <SelectItem value="turn">turn</SelectItem>
                  <SelectItem value="answer">answer</SelectItem>
                  <SelectItem value="extension">extension</SelectItem>
                </SelectContent>
              </Select>
              {suggestedArgumentType && (
                <button
                  type="button"
                  className="text-xs text-primary underline-offset-2 hover:underline"
                  onClick={() => setTagDraft((prev) => ({ ...prev, argumentType: suggestedArgumentType }))}
                >
                  Suggested: {suggestedArgumentType} — use it
                </button>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="tag-evidence-status">Evidence status</Label>
              <Select
                value={tagDraft.evidenceStatus ?? NONE_VALUE}
                onValueChange={(value) =>
                  setTagDraft((prev) => ({
                    ...prev,
                    evidenceStatus: value === NONE_VALUE ? undefined : (value as ArgumentTags["evidenceStatus"]),
                  }))
                }
              >
                <SelectTrigger id="tag-evidence-status" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE_VALUE}>None</SelectItem>
                  <SelectItem value="cited">cited</SelectItem>
                  <SelectItem value="contested">contested</SelectItem>
                  <SelectItem value="unverified">unverified</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="tag-author-id">Contributor</Label>
              <Input
                id="tag-author-id"
                list="tag-author-id-suggestions"
                value={tagDraft.authorId ?? ""}
                onChange={(e) => setTagDraft((prev) => ({ ...prev, authorId: e.target.value }))}
                placeholder="Author id"
              />
              <datalist id="tag-author-id-suggestions">
                {currentFlow &&
                  listAuthorIdsInFlow(currentFlow).map((authorId) => <option key={authorId} value={authorId} />)}
              </datalist>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={closeTagDialog}>
              Cancel
            </Button>
            <Button onClick={handleSaveTags}>Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </PanelShell>
  )
}
