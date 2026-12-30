/**
 * @fileoverview In-memory record of which flows' current content has reached
 * the user's account (`saved_flows`), so the flow tabs can show a "Saved to
 * account" marker without opening the save dialog.
 *
 * The dialog used to keep this only in its own component state, which was
 * lost every time it closed. Here it lives at module scope with a tiny
 * subscribe API (for `useSyncExternalStore`), keyed by flow id and compared by
 * `hashFlowContent` — the same fingerprint the dialog's bulk save already uses
 * to skip clean flows.
 *
 * After a reload there is no baseline, so a tab reports `"unknown"` rather
 * than guessing "saved" or "unsaved" — unless the baseline can be proven. Each
 * save also stores `{ hash, updatedAt }` in localStorage, and
 * `restoreFlowAccountBaselines` adopts one only when the account's own list
 * reports that same `updatedAt` for the same id. A different user signing in
 * on this browser (or a copy saved elsewhere since) never matches, so a stale
 * entry can only fail to restore, never claim "saved" wrongly.
 *
 * The one other version it can vouch for is a save of its own whose answer was
 * lost (`state/unansweredSaves.ts`): `adoptUnansweredFlowSave` takes the
 * account's copy as the baseline when its content is exactly what was sent.
 *
 * Ids removed from the account are stored too, and need no such proof: they
 * hold from the first render after a reload. Auto-save in mode "all" uploads
 * `"unknown"` flows, so forgetting a removal would put the flow back.
 * They are stored per account: a flow one user removed from their account says
 * nothing about the account of someone else signing in on this browser. The
 * account is learned from the list routes (`noteFlowAccount`). Until then, an
 * item any account removed counts as removed, so nothing is put back early.
 *
 * @module state/flowAccountStatus
 */

import type { Flow, Round } from "../types/flow";
import { hashFlowContent, hashRoundContent } from "./bulkRoundSave";
import { forgetUnansweredSaves, getUnansweredSaves, resetUnansweredSaves, type AccountItemKind } from "./unansweredSaves";

/**
 * `"saved"`: matches the last account save. `"unsaved"`: edited since.
 * `"removed"`: the account had it, but it was removed, here or on another
 * device. Kept across reloads. `"unknown"`: no baseline this session.
 */
export type FlowAccountStatus = "saved" | "unsaved" | "removed" | "unknown";

/** What the flow tab and round card markers say for `"removed"`. */
export const REMOVED_FROM_ACCOUNT_LABEL =
  "Removed from your account. Edits stay in this browser until you save it again.";

const STORAGE_KEY = "debate:account-save-baselines";
const REMOVED_STORAGE_KEY = "debate:account-removed-items";

const savedHashes = new Map<number, string>();
// Rounds get their own map: flow and round ids come from separate counters.
const savedRoundHashes = new Map<number, string>();

/** Ids removed from one account and not saved to it since. */
type RemovedIds = { flows: ReadonlySet<number>; rounds: ReadonlySet<number> };

/** Every removal this browser knows of. */
interface Removals {
  /** Recorded before the account was known (or before removals were stored per account). */
  unowned: RemovedIds;
  byAccount: ReadonlyMap<string, RemovedIds>;
}

const NO_IDS: RemovedIds = { flows: new Set(), rounds: new Set() };
const NO_REMOVALS: Removals = { unowned: NO_IDS, byAccount: new Map() };

let removals = NO_REMOVALS;
/** The stored text `removals` was read from or written as. */
let removedRaw: string | null = null;
/** The account the list routes last answered for; `null` until one has. */
let currentAccountId: string | null = null;

function parseRemovedIds(value: unknown): RemovedIds {
  const ids = (list: unknown) =>
    new Set(Array.isArray(list) ? list.filter((id): id is number => Number.isInteger(id)) : []);
  const stored = value as { flows?: unknown; rounds?: unknown } | null | undefined;
  return { flows: ids(stored?.flows), rounds: ids(stored?.rounds) };
}

/**
 * Stored as `{ flows, rounds, accounts: { [accountId]: { flows, rounds } } }`.
 * The top-level ids are the unowned ones, which is also the shape used before
 * removals were stored per account.
 */
function parseRemovals(raw: string | null): Removals {
  if (!raw) return NO_REMOVALS;
  try {
    const parsed = JSON.parse(raw) as { accounts?: unknown } | null;
    const accounts = parsed?.accounts;
    const entries = typeof accounts === "object" && accounts !== null ? Object.entries(accounts) : [];
    return {
      unowned: parseRemovedIds(parsed),
      byAccount: new Map(entries.map(([accountId, ids]) => [accountId, parseRemovedIds(ids)])),
    };
  } catch {
    return NO_REMOVALS;
  }
}

/**
 * Storage is read on every call, so a removal (or a new save) in another tab
 * counts here too; it is parsed only when the text changed. When a write was
 * refused, the text hasn't changed and the in-memory ids stay in force.
 */
function readRemovals(): Removals {
  if (typeof localStorage === "undefined") return removals;
  try {
    const raw = localStorage.getItem(REMOVED_STORAGE_KEY);
    if (raw !== removedRaw) {
      removals = parseRemovals(raw);
      removedRaw = raw;
    }
  } catch {
    // Storage blocked: keep what this session knows.
  }
  return removals;
}

function writeRemovals(next: Removals): void {
  removals = next;
  if (typeof localStorage === "undefined") return;
  const toStored = (ids: RemovedIds) => ({ flows: [...ids.flows], rounds: [...ids.rounds] });
  const accounts = Object.fromEntries([...next.byAccount].map(([accountId, ids]) => [accountId, toStored(ids)]));
  const raw = JSON.stringify({ ...toStored(next.unowned), accounts });
  try {
    localStorage.setItem(REMOVED_STORAGE_KEY, raw);
    removedRaw = raw;
  } catch {
    // Quota or privacy mode: still in force for this session.
  }
}

const hasIds = (ids: RemovedIds) => ids.flows.size > 0 || ids.rounds.size > 0;

/** Whether the current account no longer has the item; before the account is known, whether any account removed it. */
function isRemoved(kind: keyof RemovedIds, id: number): boolean {
  const { unowned, byAccount } = readRemovals();
  if (unowned[kind].has(id)) return true;
  if (currentAccountId !== null) return byAccount.get(currentAccountId)?.[kind].has(id) ?? false;
  return [...byAccount.values()].some((ids) => ids[kind].has(id));
}

/** Marks an item removed, or no longer removed. Returns whether that changed anything. */
function setRemoved(kind: keyof RemovedIds, id: number, removed: boolean): boolean {
  const current = readRemovals();
  const added = (ids: RemovedIds): RemovedIds => ({ ...ids, [kind]: new Set([...ids[kind], id]) });
  const dropped = (ids: RemovedIds): RemovedIds => ({
    ...ids,
    [kind]: new Set([...ids[kind]].filter((other) => other !== id)),
  });
  const byAccount = new Map(current.byAccount);
  if (removed) {
    // Checked in the list it belongs to: another account having removed it too doesn't count.
    const own = currentAccountId === null ? current.unowned : (byAccount.get(currentAccountId) ?? NO_IDS);
    if (own[kind].has(id)) return false;
    if (currentAccountId === null) {
      writeRemovals({ unowned: added(own), byAccount });
    } else {
      byAccount.set(currentAccountId, added(own));
      writeRemovals({ unowned: current.unowned, byAccount });
    }
    return true;
  }
  if (!isRemoved(kind, id)) return false;
  for (const [accountId, ids] of byAccount) {
    // With no known account, any of them may be the one that has the item again.
    if (currentAccountId === null || accountId === currentAccountId) byAccount.set(accountId, dropped(ids));
  }
  writeRemovals({ unowned: dropped(current.unowned), byAccount });
  return true;
}

/** A save the account confirmed: the content fingerprint and the `updatedAt` the server stamped on it. */
interface PersistedBaseline {
  hash: string;
  updatedAt: string;
}
type PersistedBaselines = { flows: Record<string, PersistedBaseline>; rounds: Record<string, PersistedBaseline> };

function emptyPersisted(): PersistedBaselines {
  return { flows: {}, rounds: {} };
}

function isBaseline(value: unknown): value is PersistedBaseline {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as PersistedBaseline).hash === "string" &&
    typeof (value as PersistedBaseline).updatedAt === "string"
  );
}

function readRecords(value: unknown): Record<string, PersistedBaseline> {
  const out: Record<string, PersistedBaseline> = {};
  if (typeof value !== "object" || value === null) return out;
  for (const [id, entry] of Object.entries(value)) {
    if (isBaseline(entry)) out[id] = { hash: entry.hash, updatedAt: entry.updatedAt };
  }
  return out;
}

function readPersisted(): PersistedBaselines {
  if (typeof localStorage === "undefined") return emptyPersisted();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyPersisted();
    const parsed = JSON.parse(raw) as { flows?: unknown; rounds?: unknown };
    return { flows: readRecords(parsed?.flows), rounds: readRecords(parsed?.rounds) };
  } catch {
    return emptyPersisted();
  }
}

function writePersisted(next: PersistedBaselines): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Quota or privacy mode: the in-memory baseline still works for this session.
  }
}

function persistBaseline(kind: keyof PersistedBaselines, id: number, baseline: PersistedBaseline | null): void {
  const persisted = readPersisted();
  if (baseline) persisted[kind][String(id)] = baseline;
  else delete persisted[kind][String(id)];
  writePersisted(persisted);
}
const listeners = new Set<() => void>();
let version = 0;
let restoreVersion = 0;

function notify(): void {
  version += 1;
  for (const listener of listeners) listener();
}

/**
 * Notes which account the saved-flow and saved-round routes answer for, so
 * removals count only for the account they were made in. Removals recorded
 * before any account was known are taken to be this one's. When it differs from
 * the account noted before, this session's baselines are dropped too: they
 * describe what the other account holds.
 *
 * @param accountId - The list response's `X-Account-Id`; `null` (not sent) changes nothing.
 */
export function noteFlowAccount(accountId: string | null): void {
  if (!accountId) return;
  const switched = accountId !== currentAccountId;
  if (switched && currentAccountId !== null) {
    savedHashes.clear();
    savedRoundHashes.clear();
  }
  currentAccountId = accountId;
  const { unowned, byAccount } = readRemovals();
  if (hasIds(unowned)) {
    const own = byAccount.get(accountId) ?? NO_IDS;
    writeRemovals({
      unowned: NO_IDS,
      byAccount: new Map(byAccount).set(accountId, {
        flows: new Set([...own.flows, ...unowned.flows]),
        rounds: new Set([...own.rounds, ...unowned.rounds]),
      }),
    });
  }
  if (switched) notify();
}

/**
 * Records that `flow`'s current content is what the account now holds.
 * Pass the save response's `updatedAt` so the baseline can be restored after a
 * reload (see `restoreFlowAccountBaselines`).
 */
export function recordFlowSavedToAccount(flow: Flow, updatedAt?: string): void {
  const hash = hashFlowContent(flow);
  savedHashes.set(flow.id, hash);
  setRemoved("flows", flow.id, false);
  forgetUnansweredSaves("flows", flow.id);
  if (updatedAt) persistBaseline("flows", flow.id, { hash, updatedAt });
  notify();
}

/**
 * The `updatedAt` the account stamped on the save this browser last confirmed
 * for `flow`, or `null` when there is none or it no longer matches the baseline.
 * Used as `baseUpdatedAt` so a later save can't silently overwrite a newer copy.
 */
export function getFlowAccountUpdatedAt(flow: Flow): string | null {
  const baseline = readPersisted().flows[String(flow.id)];
  if (!baseline || baseline.hash !== savedHashes.get(flow.id)) return null;
  return baseline.updatedAt;
}

/** Records that the account no longer has `flow`: it was removed, here or somewhere else. */
export function recordFlowRemovedFromAccount(flow: Pick<Flow, "id">): void {
  persistBaseline("flows", flow.id, null);
  savedHashes.delete(flow.id);
  setRemoved("flows", flow.id, true);
  forgetUnansweredSaves("flows", flow.id);
  notify();
}

/** Forgets every baseline and removal, in memory and persisted — what a sign-out leaves behind. */
export function resetFlowAccountStatus(): void {
  writePersisted(emptyPersisted());
  resetUnansweredSaves();
  currentAccountId = null;
  const { unowned, byAccount } = readRemovals();
  const anyRemoved = [unowned, ...byAccount.values()].some(hasIds);
  if (savedHashes.size === 0 && savedRoundHashes.size === 0 && !anyRemoved) return;
  savedHashes.clear();
  savedRoundHashes.clear();
  writeRemovals(NO_REMOVALS);
  notify();
}

/** Records that `round`'s current content is what the account now holds. See {@link recordFlowSavedToAccount}. */
export function recordRoundSavedToAccount(round: Round, updatedAt?: string): void {
  const hash = hashRoundContent(round);
  savedRoundHashes.set(round.id, hash);
  setRemoved("rounds", round.id, false);
  forgetUnansweredSaves("rounds", round.id);
  if (updatedAt) persistBaseline("rounds", round.id, { hash, updatedAt });
  notify();
}

/** The `updatedAt` of the save this browser last confirmed for `round`. See {@link getFlowAccountUpdatedAt}. */
export function getRoundAccountUpdatedAt(round: Round): string | null {
  const baseline = readPersisted().rounds[String(round.id)];
  if (!baseline || baseline.hash !== savedRoundHashes.get(round.id)) return null;
  return baseline.updatedAt;
}

/**
 * The newer of two account versions this browser knows of (ISO `updatedAt`s),
 * for a manual save: an open list goes stale when an auto-save lands, and the
 * baseline goes stale when the list shows another device's save.
 */
export function newerAccountVersion(a: string | null | undefined, b: string | null | undefined): string | null {
  if (!a || !b) return a || b || null;
  return a > b ? a : b;
}

/** Records that the account no longer has `round`: it was removed, here or somewhere else. */
export function recordRoundRemovedFromAccount(round: Pick<Round, "id">): void {
  persistBaseline("rounds", round.id, null);
  savedRoundHashes.delete(round.id);
  setRemoved("rounds", round.id, true);
  forgetUnansweredSaves("rounds", round.id);
  notify();
}

/** An account list row, as `GET /api/flows` and `GET /api/rounds` return it. */
export interface AccountSaveSummary {
  clientId: number;
  updatedAt: string;
}

function restoreInto(
  target: Map<number, string>,
  kind: keyof RemovedIds,
  stored: Record<string, PersistedBaseline>,
  summaries: readonly AccountSaveSummary[],
): boolean {
  let changed = false;
  for (const summary of summaries) {
    // Listed, so it is in the account again.
    if (setRemoved(kind, summary.clientId, false)) changed = true;
    if (target.has(summary.clientId)) continue;
    const entry = stored[String(summary.clientId)];
    if (entry && entry.updatedAt === summary.updatedAt) {
      target.set(summary.clientId, entry.hash);
      changed = true;
    }
  }
  return changed;
}

/**
 * Re-adopts persisted baselines the account confirms: an entry is restored only
 * when the account's list holds the same `updatedAt` for that id, which proves
 * the account still has exactly what this browser last saved. Never overrides
 * a baseline already recorded this session.
 *
 * @param flows - The account's saved-flow list (`listSavedFlows`).
 * @param rounds - The account's saved-round list (`listSavedRounds`).
 */
export function restoreFlowAccountBaselines(
  flows: readonly AccountSaveSummary[],
  rounds: readonly AccountSaveSummary[] = [],
): void {
  const stored = readPersisted();
  const flowsChanged = restoreInto(savedHashes, "flows", stored.flows, flows);
  const roundsChanged = restoreInto(savedRoundHashes, "rounds", stored.rounds, rounds);
  if (!flowsChanged && !roundsChanged) return;
  restoreVersion += 1;
  notify();
}

/**
 * The listed items that may hold a save of this browser's whose answer was
 * lost: one is on record, and no baseline has been confirmed this session.
 */
export function findUnansweredSaves(
  kind: AccountItemKind,
  summaries: readonly AccountSaveSummary[],
): AccountSaveSummary[] {
  const confirmed = kind === "flows" ? savedHashes : savedRoundHashes;
  return summaries.filter(
    ({ clientId }) => !confirmed.has(clientId) && getUnansweredSaves(kind, clientId).length > 0,
  );
}

/**
 * Takes the account's copy of a flow as the baseline if it is exactly what an
 * unanswered save from this browser sent. Returns whether it was. A copy from
 * anywhere else is left alone, as is a flow whose baseline is known by now.
 */
export function adoptUnansweredFlowSave(accountCopy: Flow, updatedAt: string): boolean {
  if (savedHashes.has(accountCopy.id)) return false;
  if (!getUnansweredSaves("flows", accountCopy.id).includes(hashFlowContent(accountCopy))) return false;
  restoreVersion += 1;
  recordFlowSavedToAccount(accountCopy, updatedAt);
  return true;
}

/** The same for a round. See {@link adoptUnansweredFlowSave}. */
export function adoptUnansweredRoundSave(accountCopy: Round, updatedAt: string): boolean {
  if (savedRoundHashes.has(accountCopy.id)) return false;
  if (!getUnansweredSaves("rounds", accountCopy.id).includes(hashRoundContent(accountCopy))) return false;
  restoreVersion += 1;
  recordRoundSavedToAccount(accountCopy, updatedAt);
  return true;
}

/** Whether `round`'s current content has reached the account. */
export function getRoundAccountStatus(round: Round): FlowAccountStatus {
  if (isRemoved("rounds", round.id)) return "removed";
  const saved = savedRoundHashes.get(round.id);
  if (saved === undefined) return "unknown";
  return saved === hashRoundContent(round) ? "saved" : "unsaved";
}

/** Whether `flow`'s current content has reached the account. */
export function getFlowAccountStatus(flow: Flow): FlowAccountStatus {
  if (isRemoved("flows", flow.id)) return "removed";
  const saved = savedHashes.get(flow.id);
  if (saved === undefined) return "unknown";
  return saved === hashFlowContent(flow) ? "saved" : "unsaved";
}

/** Subscribe to baseline changes; returns the unsubscribe function. */
export function subscribeFlowAccountStatus(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** A number that changes whenever any baseline does — the `useSyncExternalStore` snapshot. */
export function getFlowAccountStatusVersion(): number {
  return version;
}

/**
 * A number that changes only when the account's lists or an adopted unanswered save taught this browser something, not on every save. Auto-save
 * watches it: an item that was `"unknown"` until now may hold edits that were never sent.
 */
export function getAccountBaselineRestoreVersion(): number {
  return restoreVersion;
}
