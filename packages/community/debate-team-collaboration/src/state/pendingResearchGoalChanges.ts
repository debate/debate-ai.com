/**
 * @fileoverview Which contributors' research goals were changed on this device
 * without the account confirming it yet.
 *
 * Without it a goal whose save failed would undo itself: the next page load
 * reads the account's older goal and writes it over the local one. Only a
 * marker is kept, because the change itself is the goal in
 * `researchProgressGoals.ts` (no goal there means it was cleared). Each change
 * gets a fresh token, so confirming an older one can't hide a newer change
 * made in another tab. Device-local bookkeeping, never synced itself.
 *
 * Corrupt or missing JSON reads as "nothing pending", and a refused write is
 * ignored: `useResearchProgressGoalSync` also holds the token in memory while
 * the page is open.
 *
 * @module state/pendingResearchGoalChanges
 */

const STORAGE_KEY = "researchProgressGoals:pendingAccountChanges";

function readAll(): Map<string, string> {
  if (typeof localStorage === "undefined") return new Map();
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return new Map();
    return new Map(Object.entries(parsed).filter((entry): entry is [string, string] => typeof entry[1] === "string"));
  } catch {
    return new Map();
  }
}

function writeAll(pending: Map<string, string>): void {
  if (typeof localStorage === "undefined") return;
  try {
    if (pending.size === 0) localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(pending)));
  } catch {
    // Storage full or blocked: the change is still sent from memory while the page is open.
  }
}

/** The token of the contributor's unconfirmed goal change, or `undefined` when the account is up to date. */
export function getPendingResearchGoalChange(contributorId: string): string | undefined {
  return readAll().get(contributorId);
}

/** Records that the contributor's goal was just set or cleared, and returns the change's token. */
export function markPendingResearchGoalChange(contributorId: string): string {
  const token = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  writeAll(readAll().set(contributorId, token));
  return token;
}

/** Forgets a confirmed change, unless a newer one (another tab's) has been recorded since. */
export function clearPendingResearchGoalChange(contributorId: string, token: string): void {
  const pending = readAll();
  if (pending.get(contributorId) !== token) return;
  pending.delete(contributorId);
  writeAll(pending);
}
