/**
 * @fileoverview Persistent completed-task history plus a live progress board
 * for the "Research Progress Tracking" idea under Research Crowdsourcing
 * Organizer Features in TODO.md ("Show each debater's progress across
 * topics, task completion, and contribution history"). `lib/research-progress.ts`
 * already builds a `ContributorProgress` board from a caller-supplied
 * contribution list and a caller-supplied, topic-tagged, completion-stamped
 * assignment list — this module supplies both from real, persisted state
 * instead.
 *
 * `completeAndRecordResearchTask` closes the "(a) wiring real
 * task-completion events into a persisted assignment/completion history"
 * follow-up: it wraps the existing `routedTaskQueues.ts`'s
 * `completePersistedRoutedTask` (which only removes a finished assignment
 * from its topic's active queue) and additionally appends a
 * `CompletedTaskRecord` here, so a completed task is remembered instead of
 * just disappearing. `panels/TaskInboxPanel.tsx`'s "Mark complete" action
 * now calls this instead of `completePersistedRoutedTask` directly.
 *
 * `buildPersistedResearchProgressBoard` closes the "(b) a progress
 * dashboard/roster UI" follow-up's data half: it composes the persisted
 * `state/contributions.ts` contribution list with every persisted completed
 * task here plus every still-active assignment in
 * `state/routedTaskQueues.ts`, then hands the combined lists to
 * `lib/research-progress.ts`'s pure `buildResearchProgressBoard` — mirroring
 * `dailyMissionResults.ts`'s "compose the pure function directly against the
 * persisted store" convention. `panels/ResearchProgressPanel.tsx` renders it.
 *
 * Follow-up (c), feeding a contributor's topic-progress history back into
 * `progress-unlocks.ts`'s tier computation, remains open — not started.
 *
 * `verifyAndRecordResearchTask` closes the "No reviewer/verification step
 * before a task is marked complete" Known gap recorded in
 * `packages/platform/debate-help-docs/content/docs/features/task-inbox.mdx`: it credits a task marked done through
 * `state/pendingTaskVerifications.ts`'s `markRoutedTaskAwaitingVerification`
 * only once a *different* contributor confirms it, gated by
 * `lib/task-verification.ts`'s `assertVerifierAllowed`. This is additive —
 * `completeAndRecordResearchTask` is unchanged and still credits a
 * completion immediately, with no verification required.
 *
 * `CompletedTaskRecord.id` closes the "per-browser localStorage, not
 * account-synced" gap this store shared with the tools `tool-data-sync.mdx`
 * already lists: every other synced store keys its records by one stable
 * string field, and this one didn't have one. `completedResearchTasks` is
 * now registered in `debate-search-evidence`'s `TOOL_RECORD_COLLECTIONS`, so a
 * signed-in contributor's completed-task history follows them across
 * devices like the rest of `/coaching/progress`'s data already does.
 *
 * @module state/researchProgress
 */

import {
  buildResearchProgressBoard,
  type ContributorProgress,
  type TrackedTopicAssignment,
} from "../lib/research-progress";
import {
  buildLeaderboard,
  filterContributionsByKind,
  filterContributionsByRange,
  isWithinLeaderboardRange,
  type ContributionCategoryFilter,
  type ContributorStats,
  type LeaderboardRange,
} from "@debate-ai/research-evidence/src/lib/contribution-leaderboard";
import { DEFAULT_HELPFULNESS_WEIGHTS, type HelpfulnessWeights } from "@debate-ai/research-evidence/src/lib/community-rating";
import type { RoutedAssignment } from "@debate-ai/research-evidence/src/lib/research-task-routing";
import { assertVerifierAllowed } from "../lib/task-verification";
import { listContributions } from "@debate-ai/research-evidence/src/state/contributions";
import { completePersistedRoutedTask, getRoutedTaskQueue, listRoutedTaskQueues } from "./routedTaskQueues";
import { getPendingTaskVerification, removePendingTaskVerification } from "./pendingTaskVerifications";

/** One completed research task, remembered after `completePersistedRoutedTask` removes it from its active queue. */
export interface CompletedTaskRecord {
  /**
   * Stable id this record is keyed by — what lets it join
   * `debate-search-evidence`'s account-sync allowlist (see
   * `account-sync/toolRecordCollections.ts`'s `completedResearchTasks` entry). A
   * record persisted before this field existed has none and is simply never
   * matched by id: it stays valid and locally readable, just un-synced,
   * mirroring how every other `TOOL_RECORD_COLLECTIONS` store tolerates a
   * pre-existing id-less record.
   */
  id: string;
  topic: string;
  assignment: RoutedAssignment;
  completedAt: string;
  /** When this task was marked done, before verification. Only set for a task completed through `verifyAndRecordResearchTask` — a direct `completeAndRecordResearchTask` call has no separate "marked done" moment. */
  markedDoneAt?: string;
  /** Free-text id of whoever verified this completion. Only set for a task completed through `verifyAndRecordResearchTask`. */
  verifiedBy?: string;
}

const STORAGE_KEY = "completedResearchTasks";

function generateCompletedTaskId(): string {
  return `completed-research-task-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function readAll(): CompletedTaskRecord[] {
  if (typeof localStorage === "undefined") return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CompletedTaskRecord[]) : [];
  } catch {
    return [];
  }
}

function writeAll(records: CompletedTaskRecord[]): void {
  if (typeof localStorage === "undefined") return;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
}

/** Lists every persisted completed-task record, across all topics and contributors. */
export function listCompletedTaskHistory(): CompletedTaskRecord[] {
  return readAll();
}

/**
 * Deletes every persisted completed-task record for one topic, leaving every
 * other topic's history (and the active-queue store) untouched; a no-op if
 * the topic has no completed-task history. Mirrors `routedTaskQueues.ts`'s
 * `deleteRoutedTaskQueue(topicId)` — closes the "a completed task's history
 * record is never deleted" Known gap in `packages/platform/debate-help-docs/content/docs/features/research-progress-tracking.mdx`.
 */
export function deleteCompletedTaskHistoryForTopic(topic: string): void {
  writeAll(readAll().filter((record) => record.topic !== topic));
}

/**
 * Completes a routed task the same way `completePersistedRoutedTask` does
 * (removes it from its topic's stored active queue, decrements the
 * assignee's stored `activeTaskCount`) and, on success, additionally
 * appends a `CompletedTaskRecord` stamped with `completedAt` here. Returns
 * the completed assignment, or `undefined` — leaving both stores untouched
 * — if the topic has no persisted queue or no assignment for that
 * `argBlock`.
 */
export function completeAndRecordResearchTask(
  topicId: string,
  argBlock: string,
  completedAt: string,
): RoutedAssignment | undefined {
  const assignment = completePersistedRoutedTask(topicId, argBlock);
  if (!assignment) return undefined;

  const records = readAll();
  records.push({ id: generateCompletedTaskId(), topic: topicId, assignment, completedAt });
  writeAll(records);
  return assignment;
}

/**
 * Verifies a task previously marked done via
 * `state/pendingTaskVerifications.ts`'s `markRoutedTaskAwaitingVerification`,
 * crediting it only once — closing the "No reviewer/verification step
 * before a task is marked complete" Known gap recorded in
 * `packages/platform/debate-help-docs/content/docs/features/task-inbox.mdx`. Requires a `verifierId` different from the
 * assignment's own `contributorId` (via `assertVerifierAllowed`); throws
 * `VerifierIdRequiredError`/`SelfVerificationNotAllowedError` and leaves both
 * the pending and completed stores untouched if the guard fails. Returns
 * `undefined` — recording nothing — if no task is pending verification for
 * that `topicId`/`argBlock`.
 */
export function verifyAndRecordResearchTask(
  topicId: string,
  argBlock: string,
  verifierId: string,
  verifiedAt: string,
): CompletedTaskRecord | undefined {
  const pending = getPendingTaskVerification(topicId, argBlock);
  if (!pending) return undefined;

  const trimmedVerifierId = assertVerifierAllowed(pending.assignment, verifierId);

  const record: CompletedTaskRecord = {
    id: generateCompletedTaskId(),
    topic: topicId,
    assignment: pending.assignment,
    completedAt: verifiedAt,
    markedDoneAt: pending.markedDoneAt,
    verifiedBy: trimmedVerifierId,
  };

  const records = readAll();
  records.push(record);
  writeAll(records);
  removePendingTaskVerification(topicId, argBlock);
  return record;
}

/**
 * Builds the full research-progress board directly from real, persisted
 * state — every completed task recorded here (each carrying its
 * `completedAt` stamp), every assignment still active in any persisted
 * `routedTaskQueues.ts` queue (not yet completed, so no `completedAt`), and
 * every persisted contribution in `state/contributions.ts` — composing
 * `lib/research-progress.ts`'s pure `buildResearchProgressBoard` rather than
 * requiring a caller to assemble these lists themselves. An empty store
 * returns an empty board rather than throwing.
 */
export function buildPersistedResearchProgressBoard(
  weights: HelpfulnessWeights = DEFAULT_HELPFULNESS_WEIGHTS,
): ContributorProgress[] {
  const completed: TrackedTopicAssignment[] = readAll().map((record) => ({
    topic: record.topic,
    assignment: record.assignment,
    completedAt: record.completedAt,
  }));

  const active: TrackedTopicAssignment[] = listRoutedTaskQueues().flatMap(({ topicId, result }) =>
    result.assignments.map((assignment) => ({ topic: topicId, assignment })),
  );

  return buildResearchProgressBoard(listContributions(), [...completed, ...active], weights);
}

/**
 * The same completed-plus-active composition `buildPersistedResearchProgressBoard`
 * builds across every topic, scoped down to one topic — the assignment
 * source `state/topicSprints.ts`'s `buildPersistedTopicSprint` needs for a
 * single topic sprint's progress board, without pulling in every other
 * topic's assignments.
 */
export function listTrackedAssignmentsForTopic(topic: string): TrackedTopicAssignment[] {
  const completed: TrackedTopicAssignment[] = readAll()
    .filter((record) => record.topic === topic)
    .map((record) => ({ topic: record.topic, assignment: record.assignment, completedAt: record.completedAt }));

  const active: TrackedTopicAssignment[] = (getRoutedTaskQueue(topic)?.result.assignments ?? []).map(
    (assignment) => ({ topic, assignment }),
  );

  return [...completed, ...active];
}

/**
 * Builds the Contribution Leaderboard with each contributor's completed
 * research-task count folded in — closes the "(b) a 'completed tasks'
 * signal once a research-task system exists" follow-up named under the
 * "Contribution Leaderboard" bullet in TODO.md. Composes
 * `state/contributions.ts`'s persisted contribution list with this store's
 * own persisted completed-task history (grouped by `contributorId`) through
 * `contribution-leaderboard.ts`'s pure `buildLeaderboard`. Lives here,
 * rather than alongside `buildPersistedLeaderboard` in
 * `state/contributions.ts`, because this store is the one that already
 * reads the completed-task history — `state/contributions.ts` doesn't
 * depend on it, and importing it there would create a circular import
 * between the two state modules (this module already imports
 * `listContributions`).
 *
 * `range` closes the "weekly/monthly/all-time range filters" follow-up named
 * under the "Contribution Leaderboard" bullet in TODO.md: both the
 * contribution list (via `contribution-leaderboard.ts`'s
 * `filterContributionsByRange`, keyed off each contribution's `submittedAt`)
 * and this store's own completed-task counts (keyed off each record's
 * `completedAt`) are narrowed to the same trailing window before scoring, so
 * switching range changes every column consistently. Defaults to
 * `"all-time"`, matching the leaderboard's original unscoped behavior.
 *
 * `category` closes the "per-category (kind) leaderboards alongside the
 * overall one" follow-up named under the same bullet: the contribution list
 * is further narrowed to `category`'s `kind` (via `filterContributionsByKind`)
 * before scoring. A routed research task has no contribution `kind` of its
 * own, so completed-task counts are only folded in for the unscoped `"all"`
 * category — a kind-scoped board ranks purely on that category's scored
 * contributions. Defaults to `"all"`, matching the leaderboard's original
 * unscoped behavior.
 */
export function buildPersistedLeaderboardWithCompletedTasks(
  weights: HelpfulnessWeights = DEFAULT_HELPFULNESS_WEIGHTS,
  range: LeaderboardRange = "all-time",
  now: number = Date.now(),
  category: ContributionCategoryFilter = "all",
): ContributorStats[] {
  const completedTaskCounts = new Map<string, number>();
  if (category === "all") {
    for (const record of readAll()) {
      if (!isWithinLeaderboardRange(new Date(record.completedAt).getTime(), range, now)) continue;
      const contributorId = record.assignment.contributorId;
      completedTaskCounts.set(contributorId, (completedTaskCounts.get(contributorId) ?? 0) + 1);
    }
  }
  const contributions = filterContributionsByKind(filterContributionsByRange(listContributions(), range, now), category);
  return buildLeaderboard(contributions, weights, completedTaskCounts);
}
