"use client"

/**
 * @fileoverview The qualification cutoff on Coaching → Tournament results,
 * bound to the account (`state/qualificationCutoffAccount.ts`): loaded on
 * mount, and tried again when the browser comes back online.
 *
 * @module leaderboard/standings/useQualificationCutoff
 */

import { useEffect, useState, useSyncExternalStore } from "react"
import {
  createQualificationCutoffAccount,
  INITIAL_QUALIFICATION_CUTOFF_STATE,
  type QualificationCutoffAccount,
  type QualificationCutoffState,
} from "../../state/qualificationCutoffAccount"

export type UseQualificationCutoffResult = QualificationCutoffState & Pick<QualificationCutoffAccount, "save" | "retry">

export function useQualificationCutoff(endpoint: string): UseQualificationCutoffResult {
  const [account] = useState(() => createQualificationCutoffAccount(endpoint))
  const state = useSyncExternalStore(account.subscribe, account.getState, () => INITIAL_QUALIFICATION_CUTOFF_STATE)

  useEffect(() => {
    void account.load()
    const retry = () => void account.retry()
    window.addEventListener("online", retry)
    return () => window.removeEventListener("online", retry)
  }, [account])

  return { ...state, save: account.save, retry: account.retry }
}
