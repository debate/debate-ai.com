/**
 * @fileoverview Debounced auto-save of flows to the user's account
 * (`saved_flows`). Conflicts, refusals and retries follow
 * `state/accountAutoSave.ts`; this module says which flows are saved.
 *
 * By default (mode `"saved"`) only flows whose status is `"unsaved"` are
 * saved: the user already saved them once (or the account confirmed their copy
 * after a reload), so this never uploads a flow the user has not chosen to put
 * on their account. Mode `"all"` (opt-in, `state/flowAutoSaveSettings.ts`)
 * also saves `"unknown"` flows with no `baseUpdatedAt`, which the server
 * answers with a conflict if the account already holds that id; mode `"off"`
 * saves nothing. Archived flows, and flows found removed from the account, are
 * never saved.
 *
 * @module state/flowAutoSave
 */

import type { Flow } from "../types/flow";
import { fetchSavedFlow, saveFlowToAccount, type SaveFlowResult } from "../round/saved-flows-client";
import {
  AUTO_SAVE_DELAY_MS,
  AUTO_SAVE_MAX_RETRY_MS,
  AUTO_SAVE_RETRY_MS,
  createAccountAutoSaver,
  type AccountAutoSaver,
  type AccountSaveOptions,
} from "./accountAutoSave";
import {
  getFlowAccountStatus,
  getFlowAccountUpdatedAt,
  recordFlowRemovedFromAccount,
  recordFlowSavedToAccount,
} from "./flowAccountStatus";
import { hashFlowContent } from "./bulkRoundSave";
import { readFlowAutoSaveMode, type FlowAutoSaveMode } from "./flowAutoSaveSettings";

export const FLOW_AUTO_SAVE_DELAY_MS = AUTO_SAVE_DELAY_MS;
export const FLOW_AUTO_SAVE_RETRY_MS = AUTO_SAVE_RETRY_MS;
export const FLOW_AUTO_SAVE_MAX_RETRY_MS = AUTO_SAVE_MAX_RETRY_MS;

export interface FlowAutoSaveDeps {
  save?: (flow: Flow, opts: AccountSaveOptions) => Promise<SaveFlowResult>;
  /** Reads the account's copy of a flow; `null` when there is none. */
  fetchSaved?: (flowId: number) => Promise<Flow | null>;
  delayMs?: number;
  /** Read at each run, so a preference change applies without remounting. */
  getMode?: () => FlowAutoSaveMode;
}

export type FlowAutoSaver = AccountAutoSaver<Flow>;

export function createFlowAutoSaver(deps: FlowAutoSaveDeps = {}): FlowAutoSaver {
  return createAccountAutoSaver<Flow>({
    save: deps.save ?? ((flow, opts) => saveFlowToAccount(flow, opts)),
    fetchSaved: deps.fetchSaved ?? ((flowId) => fetchSavedFlow(flowId)),
    shouldSave: (flow, status, mode) => !flow.archived && (status === "unsaved" || (status === "unknown" && mode === "all")),
    hash: hashFlowContent,
    getStatus: getFlowAccountStatus,
    getUpdatedAt: getFlowAccountUpdatedAt,
    recordSaved: recordFlowSavedToAccount,
    recordRemoved: recordFlowRemovedFromAccount,
    kind: "flows",
    getMode: deps.getMode ?? readFlowAutoSaveMode,
    delayMs: deps.delayMs,
  });
}
