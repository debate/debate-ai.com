/**
 * @fileoverview Persistent storage for `research-task-routing.ts`'s
 * `ContributorAvailability` records, keyed by `contributorId` — half of the
 * "(a) persisted contributor profiles (skill level, active task count) and
 * a persisted task queue" follow-up named in the "Research Task Routing"
 * slice in TODO.md. Stores a contributor's routing profile in localStorage,
 * mirroring the existing `judgeProfiles.ts`/`brainstormIdeas.ts` persistence
 * convention (SSR/no-storage-safe, corrupt or missing JSON degrades to an
 * empty list rather than throwing). Task queue persistence is now covered by
 * `routedTaskQueues.ts`.
 *
 * `recordPersistedTaskAssigned`/`recordPersistedTaskCompleted` close the
 * "(a) wiring real task-assignment/completion events to keep a persisted
 * profile's `activeTaskCount` accurate" follow-up named under the "Research
 * Task Routing" bullet in TODO.md — they apply a `+1`/`-1` delta to a stored
 * profile's `activeTaskCount` and save the result, rather than requiring a
 * caller to read, mutate, and re-save the profile itself.
 * `routedTaskQueues.ts`'s `buildAndPersistRoutingResult`/
 * `completePersistedRoutedTask` call these on the actual assignment/
 * completion events (routing a task, marking one done).
 *
 * `upsertContributorAvailabilityProfile` closes the "a real
 * `ContributorAvailability` profile management UI" follow-up named under the
 * "Research Task Routing" bullet in TODO.md — it composes the pure
 * `buildContributorAvailabilityProfile` (validation, `activeTaskCount`
 * carry-over) directly against this store, mirroring
 * `routedTaskQueues.ts`'s "compose the pure function directly against the
 * persisted store" convention, so `panels/TaskInboxPanel.tsx`'s new
 * "Contributor availability" section can create or edit a profile in one
 * call instead of reading, validating, and saving it separately.
 *
 * @module state/contributorAvailability
 */

import {
  buildContributorAvailabilityProfile,
  type ContributorAvailability,
  type ContributorAvailabilityProfileInput,
} from "@debate-ai/research-evidence/src/lib/research-task-routing";

const STORAGE_KEY = "contributorAvailability";

function readAll(): ContributorAvailability[] {
  if (typeof localStorage === "undefined") return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ContributorAvailability[]) : [];
  } catch {
    return [];
  }
}

function writeAll(profiles: ContributorAvailability[]): void {
  if (typeof localStorage === "undefined") return;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(profiles));
}

/** Lists every persisted contributor-availability profile. */
export function listContributorAvailability(): ContributorAvailability[] {
  return readAll();
}

/** Looks up a single persisted contributor-availability profile by `contributorId`, if any. */
export function getContributorAvailability(contributorId: string): ContributorAvailability | undefined {
  return readAll().find((profile) => profile.contributorId === contributorId);
}

/** Saves a contributor-availability profile, overwriting any existing record with the same `contributorId`. */
export function saveContributorAvailability(profile: ContributorAvailability): void {
  const profiles = readAll();
  const index = profiles.findIndex((existing) => existing.contributorId === profile.contributorId);
  if (index === -1) {
    profiles.push(profile);
  } else {
    profiles[index] = profile;
  }
  writeAll(profiles);
}

/** Deletes a persisted contributor-availability profile by `contributorId`; a no-op if it isn't stored. */
export function deleteContributorAvailability(contributorId: string): void {
  writeAll(readAll().filter((profile) => profile.contributorId !== contributorId));
}

/**
 * Creates or updates a contributor's availability profile from the
 * management form. Looks up any existing profile for the (trimmed) id first
 * so `buildContributorAvailabilityProfile` can carry its `activeTaskCount`
 * over unchanged, then saves the built profile. Throws the same validation
 * error `buildContributorAvailabilityProfile` does — leaving storage
 * untouched — for a blank id or a non-positive-integer concurrency limit.
 */
export function upsertContributorAvailabilityProfile(
  input: ContributorAvailabilityProfileInput,
): ContributorAvailability {
  const existing = getContributorAvailability(input.contributorId.trim());
  const profile = buildContributorAvailabilityProfile(input, existing);
  saveContributorAvailability(profile);
  return profile;
}

/**
 * Applies a delta to a stored profile's `activeTaskCount`, floored at `0`,
 * and saves the result. Returns the updated profile, or `undefined` — leaving
 * storage untouched — if no profile is stored for `contributorId`.
 */
function adjustPersistedActiveTaskCount(contributorId: string, delta: number): ContributorAvailability | undefined {
  const profile = getContributorAvailability(contributorId);
  if (!profile) return undefined;

  const updated: ContributorAvailability = {
    ...profile,
    activeTaskCount: Math.max(0, profile.activeTaskCount + delta),
  };
  saveContributorAvailability(updated);
  return updated;
}

/**
 * Records that a contributor was just assigned a task — increments their
 * stored `activeTaskCount` by one and saves the result. Returns the updated
 * profile, or `undefined` if no profile is stored for `contributorId`.
 */
export function recordPersistedTaskAssigned(contributorId: string): ContributorAvailability | undefined {
  return adjustPersistedActiveTaskCount(contributorId, 1);
}

/**
 * Records that a contributor just completed a task — decrements their
 * stored `activeTaskCount` by one (never below zero) and saves the result.
 * Returns the updated profile, or `undefined` if no profile is stored for
 * `contributorId`.
 */
export function recordPersistedTaskCompleted(contributorId: string): ContributorAvailability | undefined {
  return adjustPersistedActiveTaskCount(contributorId, -1);
}

/**
 * Sets every stored profile's `activeTaskCount` to its number in `counts` (0
 * when absent). Writes only if a count changed.
 */
export function setPersistedActiveTaskCounts(counts: ReadonlyMap<string, number>): void {
  const profiles = readAll();
  const isCurrent = (profile: ContributorAvailability) =>
    profile.activeTaskCount === (counts.get(profile.contributorId) ?? 0);
  if (profiles.every(isCurrent)) return;
  writeAll(
    profiles.map((profile) =>
      isCurrent(profile) ? profile : { ...profile, activeTaskCount: counts.get(profile.contributorId) ?? 0 },
    ),
  );
}
