/**
 * @fileoverview The page-load merge of the quick card library with the
 * account's copy: `account-record-merge.ts`'s rules, for `QuickCard`.
 * `quick-cards-store.ts` gathers the inputs and carries out the plan.
 *
 * @module editor/quick-cards-merge
 */

import { planAccountRecordMerge, type AccountMergeInput, type AccountMergePlan } from './account-record-merge.js';
import type { QuickCard } from './quick-cards-store.js';

export type QuickCardMergeInput = AccountMergeInput<QuickCard>;
export type QuickCardMergePlan = AccountMergePlan<QuickCard>;

/** Plans one merge of the quick card library. */
export function planQuickCardMerge(input: QuickCardMergeInput): QuickCardMergePlan {
  return planAccountRecordMerge(input);
}
