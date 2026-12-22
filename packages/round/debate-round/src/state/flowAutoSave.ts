/**
 * @fileoverview Debounced auto-save of flows to the user's account
 * (`saved_flows`).
 *
 * By default (mode `"saved"`) only flows whose status is `"unsaved"` are
 * saved: the user already saved them once (or the account confirmed their copy
 * after a reload), so this never uploads a flow the user has not chosen to put
 * on their account. Mode `"all"` (opt-in, `state/flowAutoSaveSettings.ts`)
 * also saves `"unknown"` flows with no `baseUpdatedAt`, which the server
 * answers with a conflict if the account already holds that id; mode `"off"`
 * saves nothing. Each
 * save sends the last confirmed `updatedAt` as `baseUpdatedAt` and never
 * forces, so a copy saved from another device is reported as a conflict and
 * left alone for the user to resolve in Flow History. A conflicting flow, or
 * one the server refused (signed out, too large, invalid), is tried again only
 * after its content changes.
 *
 * A save that failed for a passing reason (no connection, 408, 429, 5xx) is
 * retried by itself with a growing delay, and at once through `retry()` when
 * the browser comes back online, so the last edit before a dropped connection
 * still reaches the account.
 *
 * Such a save may have landed with only its answer lost. The next attempt then
 * conflicts with this browser's own copy, so on a conflict the saver reads the
 * account's copy and, when it is exactly what an unanswered attempt sent,
 * adopts it as the base version instead of reporting a conflict.
 *
 * @module state/flowAutoSave
 */

import type { Flow } from "../types/flow";
import {
  fetchSavedFlow,
  saveFlowToAccount,
  SavedFlowRequestError,
  type SaveFlowResult,
} from "../round/saved-flows-client";
import { getFlowAccountStatus, getFlowAccountUpdatedAt, recordFlowSavedToAccount } from "./flowAccountStatus";
import { hashFlowContent } from "./bulkRoundSave";
import { readFlowAutoSaveMode, type FlowAutoSaveMode } from "./flowAutoSaveSettings";

export const FLOW_AUTO_SAVE_DELAY_MS = 5000;
/** Wait before the first retry of a failed save; doubles after each failed retry. */
export const FLOW_AUTO_SAVE_RETRY_MS = 15_000;
/** Longest wait between retries. */
export const FLOW_AUTO_SAVE_MAX_RETRY_MS = 5 * 60_000;

export interface FlowAutoSaveDeps {
  save?: (flow: Flow, opts: { baseUpdatedAt: string | null }) => Promise<SaveFlowResult>;
  /** Reads the account's copy of a flow; `null` when there is none. */
  fetchSaved?: (flowId: number) => Promise<Flow | null>;
  delayMs?: number;
  /** Read at each run, so a preference change applies without remounting. */
  getMode?: () => FlowAutoSaveMode;
}

export interface FlowAutoSaver {
  /** Notes the latest flows and (re)starts the debounce timer. */
  schedule: (flows: readonly Flow[]) => void;
  /** Saves immediately, failed flows included; resolves to the ids saved. Never rejects. */
  flush: () => Promise<number[]>;
  /** Tries again now if a save is waiting to be retried; otherwise does nothing. */
  retry: () => void;
  /** Cancels any pending save or retry, for good. A run already started finishes but is not retried. */
  dispose: () => void;
}

/** Whether a failed save is worth repeating unchanged: no answer at all, or a passing server state. */
function isTransientFailure(error: unknown): boolean {
  if (!(error instanceof SavedFlowRequestError)) return true;
  return error.status === 408 || error.status === 429 || error.status >= 500;
}

export function createFlowAutoSaver(deps: FlowAutoSaveDeps = {}): FlowAutoSaver {
  const save = deps.save ?? ((flow, opts) => saveFlowToAccount(flow, opts));
  const fetchSaved = deps.fetchSaved ?? ((flowId) => fetchSavedFlow(flowId));
  const delayMs = deps.delayMs ?? FLOW_AUTO_SAVE_DELAY_MS;
  const getMode = deps.getMode ?? readFlowAutoSaveMode;
  let latest: readonly Flow[] = [];
  let timer: ReturnType<typeof setTimeout> | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let retryDelayMs = FLOW_AUTO_SAVE_RETRY_MS;
  let running: Promise<number[]> | null = null;
  let disposed = false;
  /** Content hash of the last attempt that was refused or conflicted, by flow id. */
  const blocked = new Map<number, string>();
  /** Content hash of the last attempt that failed for a passing reason, by flow id. */
  let failed = new Map<number, string>();
  /** Content hashes of attempts that never got a clear answer, so may have landed, by flow id. */
  const unanswered = new Map<number, Set<string>>();

  const clearTimer = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };

  const clearRetryTimer = () => {
    if (retryTimer !== null) clearTimeout(retryTimer);
    retryTimer = null;
  };

  /** Saves one flow, first adopting the account's copy as the base if it is our own unanswered save. */
  const saveOne = async (flow: Flow): Promise<"saved" | "conflict"> => {
    const result = await save(flow, { baseUpdatedAt: getFlowAccountUpdatedAt(flow) });
    if (!result.conflict) {
      recordFlowSavedToAccount(flow, result.summary.updatedAt);
      return "saved";
    }
    const sent = unanswered.get(flow.id);
    if (!sent) return "conflict";
    const accountCopy = await fetchSaved(flow.id);
    if (!accountCopy || !sent.has(hashFlowContent(accountCopy))) return "conflict";
    recordFlowSavedToAccount(accountCopy, result.current.updatedAt);
    if (getFlowAccountStatus(flow) === "saved") return "saved";
    const again = await save(flow, { baseUpdatedAt: result.current.updatedAt });
    if (again.conflict) return "conflict";
    recordFlowSavedToAccount(flow, again.summary.updatedAt);
    return "saved";
  };

  const run = async (retryFailed: boolean): Promise<number[]> => {
    const saved: number[] = [];
    // Rebuilt each run, so a flow since saved, archived or closed stops being retried.
    const stillFailed = new Map<number, string>();
    const mode = getMode();
    if (mode !== "off") {
      for (const flow of latest) {
        if (flow.archived) continue;
        const status = getFlowAccountStatus(flow);
        if (status === "saved" || (status === "unknown" && mode !== "all")) continue;
        const hash = hashFlowContent(flow);
        if (blocked.get(flow.id) === hash) continue;
        if (!retryFailed && failed.get(flow.id) === hash) {
          stillFailed.set(flow.id, hash);
          continue;
        }
        try {
          if ((await saveOne(flow)) === "saved") {
            blocked.delete(flow.id);
            saved.push(flow.id);
          } else {
            blocked.set(flow.id, hash);
          }
          unanswered.delete(flow.id);
        } catch (error) {
          if (isTransientFailure(error)) {
            stillFailed.set(flow.id, hash);
            unanswered.set(flow.id, (unanswered.get(flow.id) ?? new Set()).add(hash));
          } else {
            blocked.set(flow.id, hash);
          }
        }
      }
    }
    failed = stillFailed;
    armRetry();
    return saved;
  };

  const start = (retryFailed: boolean): Promise<number[]> => {
    clearTimer();
    // Serialize: a flush while a run is in flight waits, then re-checks.
    running = (running ?? Promise.resolve([] as number[])).then(() => run(retryFailed));
    const current = running;
    void current.then(() => {
      if (running === current) running = null;
    });
    return current;
  };

  const armRetry = () => {
    if (failed.size === 0) {
      clearRetryTimer();
      retryDelayMs = FLOW_AUTO_SAVE_RETRY_MS;
      return;
    }
    // A disposed saver holds old content: retrying it later could overwrite a newer save.
    if (disposed || retryTimer !== null) return;
    retryTimer = setTimeout(() => {
      retryTimer = null;
      retryDelayMs = Math.min(retryDelayMs * 2, FLOW_AUTO_SAVE_MAX_RETRY_MS);
      void start(true);
    }, retryDelayMs);
  };

  return {
    schedule(flows) {
      if (disposed) return;
      latest = flows;
      clearTimer();
      timer = setTimeout(() => void start(false), delayMs);
    },
    flush: () => start(true),
    retry() {
      if (disposed || failed.size === 0) return;
      clearRetryTimer();
      retryDelayMs = FLOW_AUTO_SAVE_RETRY_MS;
      void start(true);
    },
    dispose() {
      disposed = true;
      clearTimer();
      clearRetryTimer();
    },
  };
}
