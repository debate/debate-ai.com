/**
 * @fileoverview The link from a flow to the REASON document it was saved as
 * by **Open flow as doc** (formerly the FIAT sidebar Tools menu).
 *
 * The link is `Flow.savedDocId`, kept on the flow itself, so it travels
 * wherever the flow does: the on-device bulk store and, with the flow's next
 * save, the account's `saved_flows` blob. That mirrors Practice vs AI's
 * `DebateVsBotRecord.savedDocId`. A link can go stale (the file was deleted,
 * or the flow came from another account), so callers check the one file
 * they are about to open with {@link checkFlowDoc} first.
 *
 * @module round/flow-doc-link
 */

import { setBulkItem, settleBulkWrites } from "@debate-ai/research-evidence/src/account-sync/bulk-storage"
import type { Flow } from "../types/flow"
import { useFlowStore } from "../state/store"
import { DEFAULT_DOCS_URL } from "./save-flow-doc"

/** `documents.id` values are positive safe integers. */
export function isFlowDocId(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0
}

/** The flow's linked doc id, or `null` when there is none or the stored value is malformed. */
export function readFlowSavedDocId(flow: Pick<Flow, "savedDocId"> | null | undefined): number | null {
  const id = flow?.savedDocId
  return isFlowDocId(id) ? id : null
}

/**
 * Returns `flows` with the flow `flowId` linked to `docId` (or unlinked for
 * `null`). Returns the same array when nothing changes (no such flow, or the
 * link is already that value), so callers can skip a write.
 */
export function withFlowSavedDoc(flows: Flow[], flowId: number, docId: number | null): Flow[] {
  const index = flows.findIndex((flow) => flow.id === flowId)
  if (index === -1) return flows
  const flow = flows[index]
  if (docId === null ? flow.savedDocId === undefined : flow.savedDocId === docId) return flows
  const next: Flow = { ...flow }
  if (docId === null) delete next.savedDocId
  else next.savedDocId = docId
  const copy = flows.slice()
  copy[index] = next
  return copy
}

/** What {@link checkFlowDoc} found out about a linked file. */
export type FlowDocCheck =
  /** The file opens for this user. */
  | "found"
  /** The file is gone (404): the link should be dropped. */
  | "missing"
  /** The file exists but isn't this user's (401/403): don't open it, but keep the link for its owner. */
  | "forbidden"
  /** Couldn't tell (offline, server error): open it and let the editor report. */
  | "unknown"

export interface CheckFlowDocOptions {
  /** Defaults to `DEFAULT_DOCS_URL`. */
  docsUrl?: string
  /** Defaults to the global `fetch`. */
  fetchImpl?: typeof fetch
}

/** Asks the app's `GET /api/doc/documents/<id>` whether the linked file still opens. Never throws. */
export async function checkFlowDoc(docId: number, options: CheckFlowDocOptions = {}): Promise<FlowDocCheck> {
  const doFetch = options.fetchImpl ?? fetch
  try {
    const response = await doFetch(`${options.docsUrl ?? DEFAULT_DOCS_URL}/${docId}`, { credentials: "include" })
    if (response.ok) return "found"
    if (response.status === 404) return "missing"
    if (response.status === 401 || response.status === 403) return "forbidden"
    return "unknown"
  } catch {
    return "unknown"
  }
}

/**
 * Links (or, with `null`, unlinks) a flow in the round workspace's store and
 * in the on-device bulk copy, and waits for that copy to be written, so a
 * full-page navigation right after can't lose the link (the workspace's own
 * persistence effect would only run after the next render). The account copy
 * follows with the flow's next save (`state/flowAutoSave.ts`, Flow History).
 * Does nothing for a flow the store doesn't hold. Never rejects.
 */
export async function storeFlowSavedDoc(flowId: number, docId: number | null): Promise<void> {
  const { flows, setFlows } = useFlowStore.getState()
  const next = withFlowSavedDoc(flows, flowId, docId)
  if (next === flows) return
  setFlows(next)
  setBulkItem("flows", JSON.stringify(next))
  await settleBulkWrites()
}
