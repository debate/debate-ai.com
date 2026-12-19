// @vitest-environment jsdom
/**
 * @fileoverview `round/flow-doc-link.ts`: reading a flow's linked doc id
 * (malformed values ignored), linking / unlinking one flow without touching
 * the others, the file check's answers per status, and writing the link to
 * the store and the on-device bulk copy.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import {
  checkFlowDoc,
  isFlowDocId,
  readFlowSavedDocId,
  storeFlowSavedDoc,
  withFlowSavedDoc,
} from "../src/round/flow-doc-link"
import { useFlowStore } from "../src/state/store"
import { getBulkItem, resetBulkStorageForTests } from "@debate-ai/research-evidence/src/account-sync/bulk-storage"
import type { Flow } from "../src/types/flow"

const flowA = { id: 1, content: "1AC", children: [] } as unknown as Flow
const flowB = { id: 2, content: "1NC", children: [], savedDocId: 40 } as unknown as Flow

beforeEach(() => {
  resetBulkStorageForTests()
  localStorage.clear()
  useFlowStore.setState({ flows: [flowA, flowB] } as never)
})
afterEach(() => {
  resetBulkStorageForTests()
  useFlowStore.setState({ flows: [] } as never)
})

describe("isFlowDocId / readFlowSavedDocId", () => {
  it("accepts positive safe integers only", () => {
    expect(isFlowDocId(7)).toBe(true)
    for (const bad of [0, -3, 1.5, Number.NaN, Number.MAX_SAFE_INTEGER + 1, "7", null, undefined]) {
      expect(isFlowDocId(bad)).toBe(false)
    }
  })

  it("reads a valid link and ignores a missing or malformed one", () => {
    expect(readFlowSavedDocId(flowB)).toBe(40)
    expect(readFlowSavedDocId(flowA)).toBeNull()
    expect(readFlowSavedDocId(null)).toBeNull()
    expect(readFlowSavedDocId({ savedDocId: "40" } as unknown as Flow)).toBeNull()
    expect(readFlowSavedDocId({ savedDocId: -1 } as Flow)).toBeNull()
  })
})

describe("withFlowSavedDoc", () => {
  it("links only the named flow, without mutating the input", () => {
    const flows = [flowA, flowB]
    const next = withFlowSavedDoc(flows, 1, 9)
    expect(next).not.toBe(flows)
    expect(next[0].savedDocId).toBe(9)
    expect(next[1]).toBe(flowB)
    expect(flowA.savedDocId).toBeUndefined()
  })

  it("unlinks by removing the key", () => {
    const next = withFlowSavedDoc([flowA, flowB], 2, null)
    expect("savedDocId" in next[1]).toBe(false)
  })

  it("returns the same array when nothing changes", () => {
    const flows = [flowA, flowB]
    expect(withFlowSavedDoc(flows, 3, 9)).toBe(flows)
    expect(withFlowSavedDoc(flows, 2, 40)).toBe(flows)
    expect(withFlowSavedDoc(flows, 1, null)).toBe(flows)
  })
})

describe("checkFlowDoc", () => {
  const answer = (status: number) => vi.fn(async () => new Response("{}", { status }))

  it("asks the documents route for that file", async () => {
    const fetchImpl = answer(200)
    expect(await checkFlowDoc(12, { fetchImpl })).toBe("found")
    expect(fetchImpl).toHaveBeenCalledWith("/api/doc/documents/12", { credentials: "include" })
  })

  it.each([
    [404, "missing"],
    [403, "forbidden"],
    [401, "forbidden"],
    [500, "unknown"],
  ] as const)("maps %i to %s", async (status, expected) => {
    expect(await checkFlowDoc(12, { fetchImpl: answer(status) })).toBe(expected)
  })

  it("says unknown, without throwing, when the request fails", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError("offline")
    })
    expect(await checkFlowDoc(12, { fetchImpl })).toBe("unknown")
  })
})

describe("storeFlowSavedDoc", () => {
  it("links the flow in the store and the on-device copy", async () => {
    await storeFlowSavedDoc(1, 55)
    expect(useFlowStore.getState().flows[0].savedDocId).toBe(55)
    const stored = JSON.parse(getBulkItem("flows")!) as Flow[]
    expect(stored.map((flow) => flow.savedDocId)).toEqual([55, 40])
  })

  it("unlinks a flow", async () => {
    await storeFlowSavedDoc(2, null)
    expect(useFlowStore.getState().flows[1].savedDocId).toBeUndefined()
    expect((JSON.parse(getBulkItem("flows")!) as Flow[])[1].savedDocId).toBeUndefined()
  })

  it("writes nothing for a flow the store doesn't hold", async () => {
    await storeFlowSavedDoc(99, 5)
    expect(getBulkItem("flows")).toBeNull()
  })
})
