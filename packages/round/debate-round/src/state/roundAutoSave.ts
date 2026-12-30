/**
 * @fileoverview Debounced auto-save of rounds to the user's account
 * (`saved_rounds`), so a changed judge, winner or grade reaches the account
 * without saving the round again from Flow History. Conflicts, refusals and
 * retries follow `state/accountAutoSave.ts`; this module says which rounds are
 * saved.
 *
 * Only rounds already on the account (status `"unsaved"`) are saved, in mode
 * `"all"` too: a round carries other people's names and emails, so putting one
 * on the account stays an explicit action. Mode `"off"` saves nothing.
 *
 * Saves the round's own row only. Its flows are saved by `createFlowAutoSaver`.
 *
 * @module state/roundAutoSave
 */

import type { Round } from "../types/flow";
import { fetchSavedRound, saveRoundToAccount, type SaveRoundResult } from "../round/saved-rounds-client";
import { createAccountAutoSaver, type AccountAutoSaver, type AccountSaveOptions } from "./accountAutoSave";
import {
  getRoundAccountStatus,
  getRoundAccountUpdatedAt,
  recordRoundRemovedFromAccount,
  recordRoundSavedToAccount,
} from "./flowAccountStatus";
import { hashRoundContent } from "./bulkRoundSave";
import { readFlowAutoSaveMode, type FlowAutoSaveMode } from "./flowAutoSaveSettings";

export interface RoundAutoSaveDeps {
  save?: (round: Round, opts: AccountSaveOptions) => Promise<SaveRoundResult>;
  /** Reads the account's copy of a round; `null` when there is none. */
  fetchSaved?: (roundId: number) => Promise<Round | null>;
  delayMs?: number;
  /** Read at each run, so a preference change applies without remounting. */
  getMode?: () => FlowAutoSaveMode;
}

export type RoundAutoSaver = AccountAutoSaver<Round>;

export function createRoundAutoSaver(deps: RoundAutoSaveDeps = {}): RoundAutoSaver {
  return createAccountAutoSaver<Round>({
    save: deps.save ?? ((round, opts) => saveRoundToAccount(round, opts)),
    fetchSaved: deps.fetchSaved ?? ((roundId) => fetchSavedRound(roundId)),
    shouldSave: (_round, status) => status === "unsaved",
    hash: hashRoundContent,
    getStatus: getRoundAccountStatus,
    getUpdatedAt: getRoundAccountUpdatedAt,
    recordSaved: recordRoundSavedToAccount,
    recordRemoved: recordRoundRemovedFromAccount,
    kind: "rounds",
    getMode: deps.getMode ?? readFlowAutoSaveMode,
    delayMs: deps.delayMs,
  });
}
