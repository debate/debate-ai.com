/**
 * @fileoverview Which of a synced store's records are in the user's account,
 * kept current while a list showing them is open, plus the badge wording
 * `FlowHistoryList` and `FlowEditLogPanel` share.
 *
 * @module hooks/useAccountCopyStatuses
 */

"use client"

import { useEffect, useMemo, useState } from "react"
import {
  getAccountCopyStatuses,
  type AccountCopyStatus,
} from "@debate-ai/research-evidence/src/account-sync/account-copy-status"
import { useToolRecordPullStatus } from "./useToolRecordPullStatus"

/** How often an open list re-reads the statuses while one is unsettled: the account sync has no "sent" event. */
export const ACCOUNT_COPY_POLL_MS = 5_000

/** Badge text and tooltip for each status. A record whose status isn't known gets no badge. */
export const ACCOUNT_COPY_BADGE: Record<AccountCopyStatus, { label: string; title: string }> = {
  saved: { label: "Synced", title: "This version has reached your account" },
  unsent: { label: "Not yet synced", title: "Not yet synced to your account" },
  "too-large": {
    label: "Too big to sync",
    title: "Over your account's size limit for one item, so it is only on this device",
  },
}

/**
 * Reading the statuses parses the whole store (up to 100 full flows for Flow
 * History), so it is repeated only while a record can still change by itself:
 * one is waiting to be sent, or the account was read but the sync hasn't
 * vouched for a record yet.
 *
 * @param collectionKey - A key from `TOOL_RECORD_COLLECTIONS`.
 * @param records - The records on screen; a new array re-reads the statuses.
 * @returns Status by record id, without the records whose status isn't known.
 */
export function useAccountCopyStatuses(
  collectionKey: string,
  records: readonly { id: string }[] | null,
): ReadonlyMap<string, AccountCopyStatus> {
  const pull = useToolRecordPullStatus(collectionKey)
  const [tick, setTick] = useState(0)
  const statuses = useMemo(
    () => getAccountCopyStatuses(collectionKey),
    // `records`, `pull` and `tick` aren't read here: each one means the answer may have changed.
    [collectionKey, records, pull, tick],
  )

  const waiting = (records ?? []).some(({ id }) => {
    const status = statuses.get(id)
    return status === "unsent" || (status === undefined && pull === "checked")
  })
  useEffect(() => {
    if (!waiting) return
    const timer = setInterval(() => setTick((n) => n + 1), ACCOUNT_COPY_POLL_MS)
    return () => clearInterval(timer)
  }, [waiting])

  return statuses
}
