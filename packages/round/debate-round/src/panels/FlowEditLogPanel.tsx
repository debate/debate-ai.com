/**
 * @fileoverview Flow Edit Log panel — the data-source half of follow-up (b)
 * under idea #16 ("Shared, Ai-Generated Debate Flow") in TODO.md.
 *
 * `SharedFlowSyncPanel` already merges and flags conflicts in whatever
 * `FlowEdit[]` it's handed, but until now nothing produced one — every
 * caller passed an empty array. This panel lets a contributor log a
 * proposed edit to a box (their own, or one they're relaying from a
 * teammate) against `state/flowEdits.ts`, so the merge preview has real
 * edits to reconcile. There is still no live transport pushing a
 * teammate's edits here automatically — a contributor types theirs in, the
 * same way `FlowAnnotationsPanel`'s drop-annotation form works.
 *
 * As the contributor types the edit's `Content`, a "Suggested from Common
 * Argument Library" list (closing follow-up (c) under idea #16) scores the
 * in-progress text against every persisted `LibraryCard`
 * (`debate-card-search`'s Common Argument Library) via
 * `flow/flow-note-suggestions.ts#suggestFlowNotesFromLibrary`, and an
 * "Insert" action fills the field with that card's formatted note — still
 * editable before logging, never applied automatically.
 *
 * Also subscribes to the browser's `storage` event via `flow/live-update.ts`'s
 * `isFlowEditLogPanelLiveUpdateStorageEvent`, so an edit logged or cleared in
 * another tab refreshes this panel's "Logged edits" list without a manual
 * reload — closing the "every other localStorage-backed panel in this repo
 * still has no cross-tab live-update mechanism" Known gap noted in
 * `shared-flow-sync.md`, for this panel.
 *
 * `flowEdits` is one of the generic `TOOL_RECORD_COLLECTIONS` (see
 * `tool-data-sync.mdx`'s "Coaching" section), synced to the account by
 * `debate-search-evidence`'s background watcher without this package knowing the
 * sync exists. Each logged edit's "Logged edits" row carries a "Synced" /
 * "Not yet synced" badge from `getToolRecordSyncStatus`, the same
 * per-record indicator `FlowHistoryList`'s History tab and Debate Editor's
 * personal dictionary already show — omitted entirely (not a third state)
 * before this collection has ever been baselined against the account.
 *
 * A `?flowEdit=<id>` deep link (`buildFlowEditOpenHref` in
 * `state/flowEditLinks.ts`, the link Settings → Saved data → **Flow Edit
 * Log** → **Manage** uses for an entry whose `flowId` it can't open on
 * `/debate`) outlines that entry, marks it `aria-current` and scrolls it into
 * view once — also when the entry only arrives with the account's tool-record
 * pull. An id that isn't on this device gets a note instead, worded by
 * whether the account was checked (`hooks/useToolRecordPullStatus.ts`).
 *
 * @module panels/FlowEditLogPanel
 */

"use client"

import { useEffect, useMemo, useState } from "react"
import { GitCommitHorizontal } from "lucide-react"

import { listCombinedPersistedLibraryCards } from "@debate-ai/research-evidence/src/state/evidenceLibraryEntries"
import type { LibraryCard } from "@debate-ai/research-evidence/src/lib/argument-library"

import {
  EmptyState,
  LabeledField,
  PanelRow,
  PanelSection,
  PanelShell,
  Pill,
} from "../ui/panels/panel-shell"
import { Button } from "../ui/primitives/button"
import { Input } from "../ui/primitives/input"
import { Textarea } from "../ui/primitives/textarea"

import { createFlowEdit, type FlowEdit } from "../flow/shared-flow-sync"
import { clearFlowEditsForFlow, listFlowEdits, saveFlowEdit } from "../state/flowEdits"
import { parseBoxPathInput } from "../flow/flow-annotations"
import { buildFlowNoteFromCard, suggestFlowNotesFromLibrary } from "../flow/flow-note-suggestions"
import { isFlowEditLogPanelLiveUpdateStorageEvent } from "../flow/live-update"
import { useFlowSyncPolling } from "../hooks/useFlowSyncPolling"
import { useFlowPresencePolling } from "../hooks/useFlowPresencePolling"
import { buildFlowPresenceSummaryText } from "../flow/flow-presence"
import { getToolRecordSyncStatus } from "@debate-ai/research-evidence/src/account-sync/tool-record-auto-sync"
import { FLOW_EDIT_LINK_PARAM } from "../state/flowEditLinks"
import { useLinkedItem } from "../hooks/useLinkedItem"
import { useToolRecordPullStatus } from "../hooks/useToolRecordPullStatus"

/** The `key` this store is registered under in `TOOL_RECORD_COLLECTIONS`. */
const FLOW_EDITS_COLLECTION_KEY = "flowEdits"

function newFlowEditId(): string {
  return `edit-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

/** Props for {@link FlowEditLogPanel}. */
export interface FlowEditLogPanelProps {
  /**
   * Called after an edit is logged or a flow's edits are cleared, so a
   * composing screen reading `state/flowEdits.ts` through its own snapshot
   * (e.g. `CoachHub`'s `SharedFlowSyncPanel`) can refresh in step.
   */
  onChange?: () => void
}

/**
 * Renders the Flow Edit Log panel: a form to log a proposed edit to a box
 * on a flow, and every persisted edit grouped by flow, newest first, with a
 * "Clear this flow's edits" action per group.
 *
 * Reads localStorage on mount (client-side), so it renders a loading state
 * during SSR/hydration rather than throwing, and again on a `storage` event
 * from another tab.
 */
export function FlowEditLogPanel({ onChange }: FlowEditLogPanelProps = {}) {
  const [edits, setEdits] = useState<FlowEdit[] | null>(null)
  const [flowId, setFlowId] = useState("")
  const [authorId, setAuthorId] = useState("")
  const [boxPathInput, setBoxPathInput] = useState("")
  const [content, setContent] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [libraryCards, setLibraryCards] = useState<LibraryCard[]>([])
  const [syncEnabled, setSyncEnabled] = useState(false)
  const pull = useToolRecordPullStatus(FLOW_EDITS_COLLECTION_KEY)
  const editIds = useMemo(() => (edits === null ? null : edits.map((edit) => edit.id)), [edits])
  const linked = useLinkedItem<HTMLDivElement>(FLOW_EDIT_LINK_PARAM, editIds, pull !== "pending")

  useEffect(() => {
    setEdits(listFlowEdits())
    setLibraryCards(listCombinedPersistedLibraryCards())
  }, [])

  const suggestions = useMemo(
    () => suggestFlowNotesFromLibrary(libraryCards, content),
    [libraryCards, content],
  )

  const refresh = () => {
    setEdits(listFlowEdits())
    onChange?.()
  }

  /**
   * Live-update the logged-edits list when another browser tab logs or
   * clears an edit. A `storage` event never fires in the tab that made the
   * write, only in other tabs.
   */
  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (!isFlowEditLogPanelLiveUpdateStorageEvent(event)) return
      refresh()
    }
    window.addEventListener("storage", handleStorage)
    return () => window.removeEventListener("storage", handleStorage)
  }, [])

  const trimmedFlowId = flowId.trim()
  const parsedFlowId = Number(trimmedFlowId)
  const syncFlowId =
    trimmedFlowId && Number.isFinite(parsedFlowId) && Number.isInteger(parsedFlowId)
      ? parsedFlowId
      : undefined

  const { status: syncStatus, lastError: syncError, pushEdit } = useFlowSyncPolling(
    syncFlowId,
    refresh,
    { enabled: syncEnabled },
  )

  const { activeEditors } = useFlowPresencePolling(syncFlowId, authorId, { enabled: syncEnabled })

  const handleLog = () => {
    if (!trimmedFlowId || !Number.isFinite(parsedFlowId) || !Number.isInteger(parsedFlowId)) {
      setError("Flow ID must be a whole number.")
      return
    }
    const boxPath = parseBoxPathInput(boxPathInput)
    if (boxPath === null) {
      setError("Box path must be comma-separated whole numbers (e.g. \"0, 1\").")
      return
    }

    try {
      const edit = createFlowEdit({
        id: newFlowEditId(),
        flowId: parsedFlowId,
        boxPath,
        authorId,
        content,
        timestampMs: Date.now(),
      })
      saveFlowEdit(edit)
      setContent("")
      setError(null)
      refresh()
      if (syncEnabled) void pushEdit(edit)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not log this edit.")
    }
  }

  const handleClearFlow = (id: number) => {
    clearFlowEditsForFlow(id)
    refresh()
  }

  if (edits === null) {
    return <div className="p-6 text-sm text-muted-foreground">Loading flow edits…</div>
  }

  const groups = new Map<number, FlowEdit[]>()
  for (const edit of edits) {
    const group = groups.get(edit.flowId)
    if (group) {
      group.push(edit)
    } else {
      groups.set(edit.flowId, [edit])
    }
  }
  const flowIds = Array.from(groups.keys()).sort((a, b) => b - a)

  const linkNote =
    linked.pending || linked.missing ? (
      <p
        role="status"
        className="rounded-md border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground"
      >
        {linked.pending
          ? "Looking for the linked flow edit in your account…"
          : pull === "checked"
            ? "The linked flow edit isn't on this device or in your account. It may have been cleared."
            : "The linked flow edit isn't on this device, and your account couldn't be checked (signed out or offline)."}
      </p>
    ) : null

  return (
    <PanelShell
      title="Flow Edit Log"
      description="Log a proposed edit so the Shared Flow Sync preview has real edits to merge."
      icon={<GitCommitHorizontal className="h-4 w-4" />}
      data-testid="flow-edit-log-panel"
    >
      {linkNote}
      <PanelSection title="Log an edit">
        <div className="flex flex-wrap gap-3">
          <LabeledField label="Flow ID" className="w-24">
            <Input value={flowId} onChange={(e) => setFlowId(e.target.value)} placeholder="7" />
          </LabeledField>
          <LabeledField label="Author ID" className="w-32">
            <Input value={authorId} onChange={(e) => setAuthorId(e.target.value)} placeholder="alice" />
          </LabeledField>
          <LabeledField label="Box path" hint="comma-separated, e.g. 0, 1" className="w-32">
            <Input value={boxPathInput} onChange={(e) => setBoxPathInput(e.target.value)} placeholder="0, 1" />
          </LabeledField>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <Button
            size="sm"
            variant={syncEnabled ? "default" : "outline"}
            className="h-6 px-2 text-xs"
            disabled={syncFlowId === undefined}
            onClick={() => setSyncEnabled((prev) => !prev)}
          >
            {syncEnabled ? "Live sync on" : "Live sync off"}
          </Button>
          {syncEnabled ? (
            <Pill>{syncStatus === "error" ? (syncError ?? "Sync error") : syncStatus}</Pill>
          ) : (
            <span>Syncs this Flow ID's edits with teammates while on.</span>
          )}
        </div>
        {syncEnabled ? (
          <p className="text-xs text-muted-foreground" data-testid="flow-presence-summary">
            {buildFlowPresenceSummaryText(activeEditors)}
          </p>
        ) : null}
        <LabeledField label="Content">
          <Textarea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="New box content…"
            className="min-h-16"
          />
        </LabeledField>
        {suggestions.length > 0 ? (
          <div className="flex flex-col gap-1.5" data-testid="flow-note-suggestions">
            <span className="text-xs font-medium text-muted-foreground">
              Suggested from Common Argument Library
            </span>
            <div className="flex flex-col gap-1.5">
              {suggestions.map(({ card, score }) => (
                <PanelRow
                  key={card.id}
                  leading={<Pill>{score}</Pill>}
                  title={`${card.argBlock} — ${card.caseArea} (${card.topic})`}
                  subtitle={card.tags.length > 0 ? card.tags.join(", ") : undefined}
                  trailing={
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setContent(buildFlowNoteFromCard(card))}
                    >
                      Insert
                    </Button>
                  }
                />
              ))}
            </div>
          </div>
        ) : null}
        <Button size="sm" onClick={handleLog}>
          Log edit
        </Button>
        {error ? <p className="text-destructive text-xs">{error}</p> : null}
      </PanelSection>

      <PanelSection title="Logged edits">
        {flowIds.length === 0 ? (
          <EmptyState title="No flow edits yet" message="Log one above to see it here." />
        ) : (
          <div className="flex flex-col gap-3">
            {flowIds.map((id) => {
              const flowEdits = [...(groups.get(id) ?? [])].sort((a, b) => b.timestampMs - a.timestampMs)
              return (
                <PanelSection
                  key={id}
                  title={`Flow ${id}`}
                  actions={
                    <Button size="sm" variant="ghost" onClick={() => handleClearFlow(id)}>
                      Clear
                    </Button>
                  }
                >
                  <div className="flex flex-col gap-2">
                    {flowEdits.map((edit) => {
                      const syncStatus = getToolRecordSyncStatus(FLOW_EDITS_COLLECTION_KEY, edit)
                      const isLinked = edit.id === linked.linkedId
                      return (
                        <div
                          key={edit.id}
                          ref={isLinked ? linked.ref : undefined}
                          data-linked={isLinked || undefined}
                          aria-current={isLinked ? "true" : undefined}
                        >
                          <PanelRow
                            className={isLinked ? "border-primary ring-2 ring-primary/30" : undefined}
                            leading={edit.boxPath.join(".")}
                            title={edit.content || "(cleared)"}
                            subtitle={edit.authorId}
                            trailing={
                              <>
                                {syncStatus !== "unknown" ? (
                                  <Pill
                                    tone={syncStatus === "synced" ? "positive" : "neutral"}
                                    className="text-[10px]"
                                  >
                                    {syncStatus === "synced" ? "Synced" : "Not yet synced"}
                                  </Pill>
                                ) : null}
                                <Pill>{new Date(edit.timestampMs).toLocaleTimeString()}</Pill>
                              </>
                            }
                          />
                        </div>
                      )
                    })}
                  </div>
                </PanelSection>
              )
            })}
          </div>
        )}
      </PanelSection>
    </PanelShell>
  )
}
