/**
 * @fileoverview Task Inbox panel — the UI follow-up named "(c) a
 * task-assignment/inbox UI" under the "Research Task Routing" bullet in
 * TODO.md.
 *
 * Reads every persisted routed task queue via `state/routedTaskQueues.ts`'s
 * `buildTaskInboxView` (itself a thin composition of `listRoutedTaskQueues`
 * against the persisted `contributorAvailability.ts` store for each
 * assignee's current skill level) and renders it grouped by topic: each
 * assignment can be marked done, which calls
 * `state/pendingTaskVerifications.ts`'s `markRoutedTaskAwaitingVerification`
 * — it removes the assignment from the stored queue and decrements the
 * assignee's stored `activeTaskCount` the same way `completePersistedRoutedTask`
 * always did, but doesn't credit it yet.
 *
 * A "Awaiting verification" section closes the "No reviewer/verification
 * step before a task is marked complete" Known gap recorded in
 * `packages/platform/debate-help-docs/content/docs/features/task-inbox.mdx`: a task marked done sits here until a
 * *different* contributor types their own id and verifies it, via
 * `state/researchProgress.ts`'s `verifyAndRecordResearchTask` (gated by
 * `lib/task-verification.ts`'s `assertVerifierAllowed` — the assignee
 * themself can't verify their own task). Only once verified does
 * `panels/ResearchProgressPanel.tsx` see the completion in its history.
 *
 * A "Route tasks" form closes the "(d) a task-routing trigger UI to
 * actually populate a topic's queue" follow-up named under the "Research
 * Task Routing" bullet in TODO.md — entering a topic id and submitting
 * calls `routePersistedTopicTasks`, which routes that topic's coverage gaps
 * against the persisted contributor list and saves the resulting queue, the
 * same composition `state/trackedArguments.ts`/`panels/
 * TopicCoverageDashboardPanel.tsx` already track that topic's checklist
 * under.
 *
 * A "My tasks" filter closes the "(e) scoping the inbox to 'my tasks' once
 * contributor identity/auth exists" follow-up named under the same bullet.
 * A contributor types their own `contributorId` into a field, and the panel
 * scopes the rendered view to it via `filterTaskInboxViewByContributor`.
 *
 * A later slice wires that field to a real signed-in identity where one is
 * available: an optional `signedInContributorId` prop (built from
 * `lib/session-identity.ts`'s `deriveContributorIdFromSessionIdentity`
 * against `apps/debate-ai.com`'s real better-auth session) seeds the
 * field's *initial* value only — a visitor who edits it keeps whatever they
 * typed, so this is a prefill, not a login.
 *
 * The same `signedInContributorId` also gates — not just prefills — each
 * pending verification's "Verifier id" field via `lib/session-identity.ts`'s
 * `deriveLockedVerifierId`: a signed-in visitor's verifier field is locked
 * to their own id (read-only), and verifying a task they completed
 * themself is disabled with an inline explanation instead of only failing
 * `assertVerifierAllowed` after the click. A signed-out visitor keeps the
 * original fully free-form field, unchanged.
 *
 * Also subscribes to the browser's `storage` event via `state/live-update.ts`'s
 * `isTaskInboxLiveUpdateStorageEvent`, so a topic routed, task marked done,
 * or task verified in another tab refreshes this panel's view without a
 * manual reload — closing the "Every other localStorage-backed panel in
 * this repo still has no cross-tab live-update mechanism" Known gap noted
 * in `shared-flow-sync.md`, for this panel.
 *
 * Every assignment and unassigned task also carries a "Reassign" control —
 * a free-form contributor-id field plus button — closing the "a
 * coach-facing override/reassign control" follow-up named under the
 * "Research Task Routing" bullet in TODO.md's Product Feature Ideas list.
 * It calls `state/routedTaskQueues.ts`'s `reassignPersistedRoutedTask`,
 * which moves the task to the typed contributor regardless of
 * `routeTasks`'s own skill/capacity rules — an intentional override, not
 * another routing pass.
 *
 * Every assignment also has a "Flag high priority"/"Unflag" toggle, closing
 * the "a task-priority indicator" follow-up named under the same bullet — a
 * flagged assignment carries a "High priority" badge and sorts ahead of its
 * topic-mates (`state/routedTaskQueues.ts`'s
 * `setPersistedRoutedTaskPriority`, backed by
 * `research-task-routing.ts`'s `setAssignmentPriority`/
 * `sortAssignmentsByPriority`), mirroring `PrepNotesPanel.tsx`'s identical
 * priority-flag control for Strategy Sync Notes. An unassigned task has the
 * same toggle too (`setPersistedUnassignedTaskPriority`), closing the "An
 * unassigned task can't be pre-flagged before it has an assignee" Known gap
 * recorded in `packages/platform/debate-help-docs/content/docs/features/task-inbox.mdx` — flagging it before it has an
 * assignee carries the flag onto whichever contributor it's later
 * assigned/reassigned to.
 *
 * A "Team capacity" section closes the "a capacity-aware view of routing
 * load across the team" follow-up named under the "Research Task Routing"
 * bullet in TODO.md — one row per contributor who currently has at least
 * one routed task, via `state/routedTaskQueues.ts`'s `buildTeamCapacityView`,
 * showing their total load, a per-topic breakdown, and an "Overloaded"
 * badge once a contributor with a persisted availability profile has met or
 * exceeded its `maxConcurrentTasks`.
 *
 * A "Contributor availability" section closes the "a real
 * `ContributorAvailability` profile management UI" follow-up named under the
 * same bullet in TODO.md's Research Crowdsourcing Organizer Features list —
 * previously the only way a profile ever came to exist was Vitest fixtures
 * or the free-form "Reassign"/"Assign to…" control, with no way to set or
 * change a contributor's skill level or concurrency limit at all. A form
 * (contributor id, skill level, max concurrent tasks) creates a new profile
 * or, when "Edit" is clicked on an existing row, updates it in place via
 * `state/contributorAvailability.ts`'s `upsertContributorAvailabilityProfile`
 * — which always carries the edited profile's current `activeTaskCount`
 * over unchanged, since that field is auto-tracked by routing/completion
 * events, not something this form ever sets directly. "Delete" removes a
 * profile outright (`deleteContributorAvailability`); any tasks already
 * routed to that contributor id stay routed, just without a
 * `contributorSkillLevel`/capacity enrichment from then on, same as a
 * profile that's since expired any other way.
 *
 * @module panels/TaskInboxPanel
 */

"use client"

import { useEffect, useState } from "react"
import { Badge } from "@debate-ai/research-evidence/src/ui/primitives/badge"
import { Button } from "@debate-ai/research-evidence/src/ui/primitives/button"
import { Input } from "@debate-ai/research-evidence/src/ui/primitives/input"
import { Label } from "@debate-ai/research-evidence/src/ui/primitives/label"
import { EmptyState, PanelSection, PanelShell } from "@debate-ai/research-evidence/src/ui/panels/panel-shell"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@debate-ai/research-evidence/src/ui/primitives/select"
import {
  buildTaskInboxView,
  buildTeamCapacityView,
  filterTaskInboxViewByContributor,
  getRoutedTaskQueue,
  reassignPersistedRoutedTask,
  routePersistedTopicTasks,
  setPersistedRoutedTaskPriority,
  setPersistedUnassignedTaskPriority,
  type TaskInboxTopic,
  type TeamCapacityRow,
} from "../state/routedTaskQueues"
import { verifyAndRecordResearchTask } from "../state/researchProgress"
import {
  listPendingTaskVerifications,
  markRoutedTaskAwaitingVerification,
  type PendingTaskVerification,
} from "../state/pendingTaskVerifications"
import {
  deleteContributorAvailability,
  listContributorAvailability,
  upsertContributorAvailabilityProfile,
} from "../state/contributorAvailability"
import { listTrackedTopics } from "@debate-ai/research-evidence/src/state/trackedArguments"
import { deriveLockedVerifierId, isOwnContributorRow } from "@debate-ai/research-evidence/src/lib/session-identity"
import { isTaskInboxLiveUpdateStorageEvent } from "@debate-ai/research-evidence/src/state/live-update"
import type { CoverageLevel } from "@debate-ai/research-evidence/src/lib/topic-coverage"
import type {
  ContributorAvailability,
  RoutedAssignment,
  RoutingResult,
  SkillLevel,
} from "@debate-ai/research-evidence/src/lib/research-task-routing"

const LEVEL_VARIANT: Record<CoverageLevel, "default" | "secondary" | "outline"> = {
  missing: "default",
  thin: "secondary",
  covered: "outline",
}

const SKILL_LEVELS: SkillLevel[] = ["novice", "intermediate", "advanced"]

const EMPTY_AVAILABILITY_FORM = { contributorId: "", skillLevel: "novice" as SkillLevel, maxConcurrentTasks: "2" }

const countTasks = (count: number) => `${count} task${count === 1 ? "" : "s"}`

/** Says what routing `topicId` changed, given its assignments from before. */
function describeRouting(topicId: string, before: RoutedAssignment[], result: RoutingResult): string {
  const had = new Set(before.map(({ task }) => task.argBlock))
  const has = new Set(result.assignments.map(({ task }) => task.argBlock))
  const added = result.assignments.filter(({ task }) => !had.has(task.argBlock)).length
  const removed = before.filter(({ task }) => !has.has(task.argBlock)).length
  const waiting = result.unassignedTasks.length
  return [
    added > 0
      ? `Routed ${added} new task${added === 1 ? "" : "s"} for "${topicId}".`
      : `No new tasks to route for "${topicId}".`,
    removed > 0 && `Removed ${countTasks(removed)} no longer on its checklist.`,
    waiting > 0 && `${countTasks(waiting)} ${waiting === 1 ? "has" : "have"} no available contributor.`,
  ]
    .filter(Boolean)
    .join(" ")
}

export interface TaskInboxPanelProps {
  /**
   * A contributor id to prefill the "My tasks" field with, typically
   * derived from a real signed-in session via
   * `deriveContributorIdFromSessionIdentity`. Only seeds that field's
   * initial value — once a visitor edits it by hand, this prop is ignored
   * for the rest of the panel's life so it never overwrites what they typed.
   *
   * Every pending verification's "Verifier id" field is treated
   * differently: when set, that field is locked to this id (not just
   * prefilled) via `deriveLockedVerifierId`, and verifying a task assigned
   * to this same id is disabled outright. A signed-out visitor (this prop
   * unset) keeps the original fully free-form verifier field.
   */
  signedInContributorId?: string
}

/**
 * Renders the Task Inbox: every topic with a persisted routed task queue,
 * its assignments (contributor, task, required skill) with a "Mark
 * complete" action, and any tasks nobody was eligible/available for.
 *
 * Reads localStorage on mount only (client-side), so it renders an empty
 * state during SSR/hydration rather than throwing.
 */
export function TaskInboxPanel({ signedInContributorId }: TaskInboxPanelProps = {}) {
  const [topics, setTopics] = useState<TaskInboxTopic[] | null>(null)
  const [capacity, setCapacity] = useState<TeamCapacityRow[]>([])
  const [pending, setPending] = useState<PendingTaskVerification[]>([])
  const [trackedTopics, setTrackedTopics] = useState<string[]>([])
  const [routeTopic, setRouteTopic] = useState("")
  const [routeError, setRouteError] = useState<string | null>(null)
  const [routeStatus, setRouteStatus] = useState<string | null>(null)
  const [myContributorId, setMyContributorId] = useState("")
  const [hasEditedMyId, setHasEditedMyId] = useState(false)
  const [verifierIds, setVerifierIds] = useState<Record<string, string>>({})
  const [verifyErrors, setVerifyErrors] = useState<Record<string, string>>({})
  const [reassignInputs, setReassignInputs] = useState<Record<string, string>>({})
  const [profiles, setProfiles] = useState<ContributorAvailability[]>([])
  const [availabilityForm, setAvailabilityForm] = useState(EMPTY_AVAILABILITY_FORM)
  const [editingProfileId, setEditingProfileId] = useState<string | null>(null)
  const [availabilityError, setAvailabilityError] = useState<string | null>(null)

  useEffect(() => {
    setTopics(buildTaskInboxView())
    setCapacity(buildTeamCapacityView())
    setPending(listPendingTaskVerifications())
    setTrackedTopics(listTrackedTopics())
    setProfiles(listContributorAvailability())
  }, [])

  useEffect(() => {
    if (!hasEditedMyId && signedInContributorId) {
      setMyContributorId(signedInContributorId)
    }
  }, [signedInContributorId, hasEditedMyId])

  /**
   * Live-update the inbox when another browser tab routes a topic, marks a
   * task done, or verifies one. A `storage` event never fires in the tab
   * that made the write, only in other tabs.
   */
  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (!isTaskInboxLiveUpdateStorageEvent(event)) return
      setTopics(buildTaskInboxView())
      setCapacity(buildTeamCapacityView())
      setPending(listPendingTaskVerifications())
      setTrackedTopics(listTrackedTopics())
      setProfiles(listContributorAvailability())
    }
    window.addEventListener("storage", handleStorage)
    return () => window.removeEventListener("storage", handleStorage)
  }, [])

  const pendingKey = (topicId: string, argBlock: string) => `${topicId}::${argBlock}`

  const handleMarkDone = (topicId: string, argBlock: string) => {
    markRoutedTaskAwaitingVerification(topicId, argBlock, new Date().toISOString())
    setTopics(buildTaskInboxView())
    setCapacity(buildTeamCapacityView())
    setProfiles(listContributorAvailability())
    setPending(listPendingTaskVerifications())
  }

  const handleVerify = (topicId: string, argBlock: string, verifierIdOverride?: string) => {
    const key = pendingKey(topicId, argBlock)
    const verifierId = (verifierIdOverride ?? verifierIds[key] ?? "").trim()
    try {
      verifyAndRecordResearchTask(topicId, argBlock, verifierId, new Date().toISOString())
      setPending(listPendingTaskVerifications())
      setVerifierIds((prev) => ({ ...prev, [key]: "" }))
      setVerifyErrors((prev) => ({ ...prev, [key]: "" }))
    } catch (error) {
      setVerifyErrors((prev) => ({
        ...prev,
        [key]: error instanceof Error ? error.message : "Could not verify this task.",
      }))
    }
  }

  const handleTogglePriority = (topicId: string, argBlock: string, currentPriority?: "normal" | "high") => {
    setPersistedRoutedTaskPriority(topicId, argBlock, currentPriority === "high" ? "normal" : "high")
    setTopics(buildTaskInboxView())
  }

  const handleToggleUnassignedTaskPriority = (
    topicId: string,
    argBlock: string,
    currentPriority?: "normal" | "high",
  ) => {
    setPersistedUnassignedTaskPriority(topicId, argBlock, currentPriority === "high" ? "normal" : "high")
    setTopics(buildTaskInboxView())
  }

  const handleReassign = (topicId: string, argBlock: string) => {
    const key = pendingKey(topicId, argBlock)
    const newContributorId = (reassignInputs[key] ?? "").trim()
    if (!newContributorId) return
    reassignPersistedRoutedTask(topicId, argBlock, newContributorId)
    setReassignInputs((prev) => ({ ...prev, [key]: "" }))
    setTopics(buildTaskInboxView())
    setCapacity(buildTeamCapacityView())
    setProfiles(listContributorAvailability())
  }

  const handleRoute = (topicId: string) => {
    const trimmed = topicId.trim()
    if (!trimmed) {
      setRouteError("Enter a topic to route.")
      setRouteStatus(null)
      return
    }
    const before = getRoutedTaskQueue(trimmed)?.result.assignments ?? []
    setRouteStatus(describeRouting(trimmed, before, routePersistedTopicTasks(trimmed)))
    setRouteError(null)
    setRouteTopic("")
    setTopics(buildTaskInboxView())
    setCapacity(buildTeamCapacityView())
    setTrackedTopics(listTrackedTopics())
    setProfiles(listContributorAvailability())
  }

  const handleEditProfile = (profile: ContributorAvailability) => {
    setEditingProfileId(profile.contributorId)
    setAvailabilityForm({
      contributorId: profile.contributorId,
      skillLevel: profile.skillLevel,
      maxConcurrentTasks: String(profile.maxConcurrentTasks),
    })
    setAvailabilityError(null)
  }

  const handleCancelEditProfile = () => {
    setEditingProfileId(null)
    setAvailabilityForm(EMPTY_AVAILABILITY_FORM)
    setAvailabilityError(null)
  }

  const handleSaveProfile = () => {
    try {
      upsertContributorAvailabilityProfile({
        contributorId: availabilityForm.contributorId,
        skillLevel: availabilityForm.skillLevel,
        maxConcurrentTasks: Number(availabilityForm.maxConcurrentTasks),
      })
      setProfiles(listContributorAvailability())
      setCapacity(buildTeamCapacityView())
      setTopics(buildTaskInboxView())
      setEditingProfileId(null)
      setAvailabilityForm(EMPTY_AVAILABILITY_FORM)
      setAvailabilityError(null)
    } catch (error) {
      setAvailabilityError(error instanceof Error ? error.message : "Could not save this profile.")
    }
  }

  const handleDeleteProfile = (contributorId: string) => {
    deleteContributorAvailability(contributorId)
    setProfiles(listContributorAvailability())
    setCapacity(buildTeamCapacityView())
    setTopics(buildTaskInboxView())
    if (editingProfileId === contributorId) {
      handleCancelEditProfile()
    }
  }

  if (topics === null) {
    return <div className="p-6 text-sm text-muted-foreground">Loading task inbox…</div>
  }

  const routeForm = (
    <div className="rounded-lg border border-border p-4 space-y-3">
      <div className="space-y-1.5">
        <Label htmlFor="task-inbox-route-topic">Route a topic's tasks</Label>
        <div className="flex flex-wrap gap-2">
          <Input
            id="task-inbox-route-topic"
            value={routeTopic}
            onChange={(e) => setRouteTopic(e.target.value)}
            placeholder="Energy Policy"
            className="max-w-sm"
          />
          <Button onClick={() => handleRoute(routeTopic)}>Route tasks</Button>
        </div>
        <p className="text-xs text-muted-foreground">
          Routes that topic's under-covered arguments (from the Topic Coverage Dashboard checklist) to
          the least-loaded eligible contributor and adds them to the inbox below. Routing a topic again
          only adds new gaps; tasks people already have stay with them.
        </p>
      </div>
      {trackedTopics.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {trackedTopics.map((existing) => (
            <Button key={existing} size="sm" variant="outline" onClick={() => handleRoute(existing)}>
              {existing}
            </Button>
          ))}
        </div>
      )}
      {routeError && <p className="text-sm text-destructive">{routeError}</p>}
      <p role="status" className="text-sm text-muted-foreground empty:hidden">
        {routeStatus}
      </p>
    </div>
  )

  const myTasksFilter = (
    <div className="rounded-lg border border-border p-4 space-y-1.5">
      <Label htmlFor="task-inbox-my-id">My tasks</Label>
      <Input
        id="task-inbox-my-id"
        value={myContributorId}
        onChange={(e) => {
          setHasEditedMyId(true)
          setMyContributorId(e.target.value)
        }}
        placeholder="alice"
        className="max-w-sm"
      />
      <p className="text-xs text-muted-foreground">
        {signedInContributorId
          ? "Prefilled from your signed-in account — edit it if your tasks were routed under a different contributor id."
          : "Enter your contributor id to scope the inbox below to just your own assignments. This is a free-form filter, not a login."}
      </p>
    </div>
  )

  const availabilitySection = (
    <PanelSection
      title="Contributor availability"
      description="Manage each contributor's skill level and concurrency limit — routing and the Team capacity view below both read this roster. Active task counts update automatically as tasks are routed, reassigned, and completed; this form never edits them directly."
    >
      <div className="flex flex-wrap items-end gap-2">
        <div className="space-y-1.5">
          <Label htmlFor="task-inbox-availability-id">Contributor id</Label>
          <Input
            id="task-inbox-availability-id"
            value={availabilityForm.contributorId}
            onChange={(e) => setAvailabilityForm((prev) => ({ ...prev, contributorId: e.target.value }))}
            placeholder="alice"
            className="max-w-[10rem]"
            disabled={editingProfileId !== null}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="task-inbox-availability-skill">Skill level</Label>
          <Select
            value={availabilityForm.skillLevel}
            onValueChange={(value) => setAvailabilityForm((prev) => ({ ...prev, skillLevel: value as SkillLevel }))}
          >
            <SelectTrigger id="task-inbox-availability-skill" className="w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SKILL_LEVELS.map((level) => (
                <SelectItem key={level} value={level} className="capitalize">
                  {level}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="task-inbox-availability-max">Max concurrent tasks</Label>
          <Input
            id="task-inbox-availability-max"
            type="number"
            min={1}
            step={1}
            value={availabilityForm.maxConcurrentTasks}
            onChange={(e) => setAvailabilityForm((prev) => ({ ...prev, maxConcurrentTasks: e.target.value }))}
            className="w-32"
          />
        </div>
        <Button onClick={handleSaveProfile}>{editingProfileId ? "Update profile" : "Add profile"}</Button>
        {editingProfileId && (
          <Button variant="outline" onClick={handleCancelEditProfile}>
            Cancel
          </Button>
        )}
      </div>
      {availabilityError && <p className="text-sm text-destructive">{availabilityError}</p>}
      {profiles.length > 0 && (
        <div className="space-y-2 pt-1">
          {profiles.map((profile) => (
            <div
              key={profile.contributorId}
              className="flex flex-wrap items-center gap-2 rounded-md border border-border px-3 py-2 text-sm"
            >
              <span className="font-medium text-foreground">{profile.contributorId}</span>
              <Badge variant="outline" className="capitalize">
                {profile.skillLevel}
              </Badge>
              <Badge variant="outline">
                {profile.activeTaskCount} / {profile.maxConcurrentTasks} tasks
              </Badge>
              <div className="ml-auto flex gap-2">
                <Button size="sm" variant="outline" onClick={() => handleEditProfile(profile)}>
                  Edit
                </Button>
                <Button size="sm" variant="outline" onClick={() => handleDeleteProfile(profile.contributorId)}>
                  Delete
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </PanelSection>
  )

  const trimmedMyId = myContributorId.trim()
  const visibleTopics = trimmedMyId ? filterTaskInboxViewByContributor(topics, trimmedMyId) : topics

  // The route form, "My tasks" filter, "Contributor availability", "Team
  // capacity", and "Awaiting verification" sections all render regardless of
  // whether any topic queue is persisted — a pending verification lives in
  // its own store and must stay verifiable even after its queue is gone
  // (e.g. deleted or cleared).
  return (
    <PanelShell
      title="Task Inbox"
      description="Research tasks routed to contributors, grouped by topic. Mark a task done once it's finished, then a different contributor verifies it before it counts as complete."
    >
      {routeForm}
      {myTasksFilter}
      {availabilitySection}
      {topics.length === 0 && (
        <EmptyState
          title="No research tasks routed yet."
          message="Route a topic above, or the inbox fills in once a topic's coverage gaps are routed to contributors some other way."
        />
      )}
      {topics.length > 0 && trimmedMyId && visibleTopics.length === 0 && (
        <EmptyState title={`No tasks routed to "${trimmedMyId}" right now.`} />
      )}
      {capacity.length > 0 && (
        <PanelSection
          title="Team capacity"
          description="Currently-routed load per contributor, across every topic."
        >
          <div className="space-y-2">
            {capacity.map((row) => (
              <div
                key={row.contributorId}
                className="flex flex-wrap items-center gap-2 rounded-md border border-border px-3 py-2 text-sm"
              >
                <span className="font-medium text-foreground">{row.contributorId}</span>
                <Badge variant="outline">
                  {row.activeTaskCount} task{row.activeTaskCount === 1 ? "" : "s"}
                </Badge>
                {row.skillLevel && (
                  <Badge variant="outline" className="capitalize">
                    {row.skillLevel}
                  </Badge>
                )}
                {row.isOverloaded && <Badge variant="destructive">Overloaded</Badge>}
                <span className="text-xs text-muted-foreground">
                  {row.topicCounts
                    .map((topic) => `${topic.topicId} (${topic.count})`)
                    .join(", ")}
                </span>
              </div>
            ))}
          </div>
        </PanelSection>
      )}
      {pending.length > 0 && (
        <PanelSection
          title="Awaiting verification"
          description="A task marked done doesn't count as complete until a different contributor verifies it."
        >
          <div className="space-y-2">
            {pending.map((record) => {
              const key = pendingKey(record.topicId, record.assignment.task.argBlock)
              const isSelfAssignment = isOwnContributorRow(
                record.assignment.contributorId,
                signedInContributorId,
              )
              const lockedVerifierId = deriveLockedVerifierId(
                record.assignment.contributorId,
                signedInContributorId,
              )
              const verifierValue = lockedVerifierId || (verifierIds[key] ?? "")
              return (
                <div
                  key={key}
                  className="flex flex-col gap-2 rounded-md border border-dashed border-border px-3 py-2 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-medium text-foreground">{record.assignment.task.argBlock}</span>
                    <span className="text-muted-foreground">({record.topicId}) — done by</span>
                    <span className="font-medium text-foreground">{record.assignment.contributorId}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Input
                      value={verifierValue}
                      onChange={(e) => setVerifierIds((prev) => ({ ...prev, [key]: e.target.value }))}
                      placeholder="Verifier id"
                      className="h-8 max-w-[10rem]"
                      disabled={!!lockedVerifierId || isSelfAssignment}
                      readOnly={!!lockedVerifierId}
                    />
                    <Button
                      size="sm"
                      disabled={isSelfAssignment}
                      onClick={() =>
                        handleVerify(record.topicId, record.assignment.task.argBlock, lockedVerifierId || undefined)
                      }
                    >
                      Verify
                    </Button>
                  </div>
                  {isSelfAssignment && (
                    <p className="w-full text-xs text-muted-foreground">
                      You completed this task — a different contributor must verify it.
                    </p>
                  )}
                  {!isSelfAssignment && lockedVerifierId && (
                    <p className="w-full text-xs text-muted-foreground">
                      Verifying as your signed-in id.
                    </p>
                  )}
                  {verifyErrors[key] && (
                    <p className="w-full text-xs text-destructive">{verifyErrors[key]}</p>
                  )}
                </div>
              )
            })}
          </div>
        </PanelSection>
      )}
      {visibleTopics.map((topic) => (
        <div key={topic.topicId} className="rounded-lg border border-border p-4">
          <h2 className="mb-3 text-sm font-semibold text-foreground">{topic.topicId}</h2>
          {topic.assignments.length === 0 && topic.unassignedTasks.length === 0 ? (
            <p className="text-sm text-muted-foreground">No tasks routed for this topic.</p>
          ) : (
            <div className="space-y-2">
              {topic.assignments.map((assignment) => {
                const key = pendingKey(topic.topicId, assignment.task.argBlock)
                return (
                  <div
                    key={assignment.task.argBlock}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border px-3 py-2"
                  >
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-medium text-foreground">{assignment.task.argBlock}</span>
                      <Badge variant={LEVEL_VARIANT[assignment.task.level]}>{assignment.task.level}</Badge>
                      {assignment.priority === "high" && <Badge variant="destructive">High priority</Badge>}
                      <span className="text-muted-foreground">assigned to</span>
                      <span className="font-medium text-foreground">{assignment.contributorId}</span>
                      {assignment.contributorSkillLevel && (
                        <Badge variant="outline" className="capitalize">
                          {assignment.contributorSkillLevel}
                        </Badge>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Input
                        value={reassignInputs[key] ?? ""}
                        onChange={(e) => setReassignInputs((prev) => ({ ...prev, [key]: e.target.value }))}
                        placeholder="Reassign to…"
                        className="h-8 max-w-[10rem]"
                        aria-label={`Reassign ${assignment.task.argBlock} to`}
                      />
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={!(reassignInputs[key] ?? "").trim()}
                        onClick={() => handleReassign(topic.topicId, assignment.task.argBlock)}
                      >
                        Reassign
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          handleTogglePriority(topic.topicId, assignment.task.argBlock, assignment.priority)
                        }
                      >
                        {assignment.priority === "high" ? "Unflag" : "Flag high priority"}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleMarkDone(topic.topicId, assignment.task.argBlock)}
                      >
                        Mark done
                      </Button>
                    </div>
                  </div>
                )
              })}
              {topic.unassignedTasks.length > 0 && (
                <p className="pt-1 text-xs font-medium uppercase text-muted-foreground">Unassigned</p>
              )}
              {topic.unassignedTasks.map((task) => {
                const key = pendingKey(topic.topicId, task.argBlock)
                return (
                  <div
                    key={task.argBlock}
                    className="flex flex-wrap items-center gap-2 rounded-md border border-dashed border-border px-3 py-2 text-sm"
                  >
                    <span className="font-medium text-foreground">{task.argBlock}</span>
                    <Badge variant={LEVEL_VARIANT[task.level]}>{task.level}</Badge>
                    {task.priority === "high" && <Badge variant="destructive">High priority</Badge>}
                    <span className="text-muted-foreground">
                      unassigned — no eligible contributor available
                    </span>
                    <Input
                      value={reassignInputs[key] ?? ""}
                      onChange={(e) => setReassignInputs((prev) => ({ ...prev, [key]: e.target.value }))}
                      placeholder="Assign to…"
                      className="h-8 max-w-[10rem]"
                      aria-label={`Assign ${task.argBlock} to`}
                    />
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!(reassignInputs[key] ?? "").trim()}
                      onClick={() => handleReassign(topic.topicId, task.argBlock)}
                    >
                      Assign
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleToggleUnassignedTaskPriority(topic.topicId, task.argBlock, task.priority)}
                    >
                      {task.priority === "high" ? "Unflag" : "Flag high priority"}
                    </Button>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      ))}
    </PanelShell>
  )
}
