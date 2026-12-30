/**
 * @fileoverview Decides how this browser's copy of a synced library (quick
 * cards, flashcards) and the account's combine on a page load. Pure: the
 * caller gathers the inputs and carries out the plan.
 *
 * A record both sides hold goes to whichever copy was edited last
 * (`updatedAt`), the same rule the `PUT` routes enforce. A record only one
 * side holds is copied to the other, unless it is missing because it was
 * deleted.
 *
 * @module editor/account-record-merge
 */

export interface MergeableRecord {
  id: string;
  /** Epoch ms of the last edit; a record without one counts as older than any that has it. */
  updatedAt?: number;
}

export interface AccountMergeInput<T extends MergeableRecord> {
  /** This browser's records now. */
  local: T[];
  /** The account's records. */
  remote: readonly T[];
  /** Ids this browser held when the account was asked; one gone since was deleted here meanwhile. */
  heldAtStart: ReadonlySet<string>;
  /** Records deleted here that this account hasn't confirmed: id → when (epoch ms, if known). */
  pendingDeletes: ReadonlyMap<string, number | undefined>;
  /** Ids deleted on another device since the last merge. */
  deletedElsewhere: ReadonlySet<string>;
  /** Whether two copies hold the same thing, so neither replaces the other whatever their times say. */
  sameContent?: (a: T, b: T) => boolean;
}

export interface AccountMergePlan<T extends MergeableRecord> {
  /** The merged library; the same array as `local` when nothing changes here. */
  cards: T[];
  /** Records the account lacks, or holds an older copy of. */
  push: T[];
  /** Ids whose delete has to be sent again. */
  resendDeletes: string[];
  /** Pending deletes with nothing left to send. */
  settledDeletes: string[];
}

const editedAt = (record: MergeableRecord): number => record.updatedAt ?? 0;

/** Plans one merge. See the module doc for the rules. */
export function planAccountRecordMerge<T extends MergeableRecord>(input: AccountMergeInput<T>): AccountMergePlan<T> {
  const { local, remote, heldAtStart, pendingDeletes, deletedElsewhere, sameContent } = input;
  const remoteById = new Map(remote.map((record) => [record.id, record]));
  const localIds = new Set(local.map((record) => record.id));

  const push: T[] = [];
  const cards: T[] = [];
  let changed = false;
  for (const record of local) {
    const account = remoteById.get(record.id);
    if (!account && deletedElsewhere.has(record.id)) {
      changed = true;
    } else if (account && sameContent?.(record, account)) {
      cards.push(record);
    } else if (account && editedAt(account) > editedAt(record)) {
      cards.push(account);
      changed = true;
    } else {
      cards.push(record);
      if (!account || editedAt(record) > editedAt(account)) push.push(record);
    }
  }

  const resendDeletes: string[] = [];
  const settledDeletes: string[] = [];
  for (const [id, deletedAt] of pendingDeletes) {
    const account = remoteById.get(id);
    // Held here again (re-imported), already gone from the account, or edited
    // on another device after it was deleted here: the delete no longer applies.
    const editedSince = account && deletedAt !== undefined && editedAt(account) > deletedAt;
    if (localIds.has(id) || !account || editedSince) settledDeletes.push(id);
    else resendDeletes.push(id);
  }

  const resending = new Set(resendDeletes);
  const settled = new Set(settledDeletes);
  for (const account of remoteById.values()) {
    if (localIds.has(account.id) || resending.has(account.id)) continue;
    if (heldAtStart.has(account.id) && !settled.has(account.id)) continue;
    cards.push(account);
    changed = true;
  }

  return { cards: changed ? cards : local, push, resendDeletes, settledDeletes };
}
