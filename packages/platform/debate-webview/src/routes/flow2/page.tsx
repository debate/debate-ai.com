"use client"

/**
 * flow2 (`/flow2`): the beginner-friendly Public Forum flow for lay judges,
 * owned by `@debate-ai/flow2`. Its styles come in through `styles/app.css`.
 * flow2 knows nothing about accounts, so this page tells it which saved rounds
 * have reached the judge's.
 */
import { Flow2App } from "@debate-ai/flow2"
import { getAccountCopyStatuses } from "@debate-ai/research-evidence/src/account-sync/account-copy-status"

const readAccountStatuses = () => getAccountCopyStatuses("flow2SavedRounds")

export default function Flow2Route() {
  return <Flow2App readAccountStatuses={readAccountStatuses} />
}
