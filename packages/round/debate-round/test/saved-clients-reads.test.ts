/**
 * The read and delete halves of the saved flows/rounds clients: a 401 means
 * "signed out" (null, not an error), a 404 on a single item means "not found",
 * and every other failure surfaces the server's message.
 */

import { afterEach, describe, expect, it, vi } from "vite-plus/test"
import { deleteSavedFlow, fetchSavedFlow, listSavedFlows } from "../src/round/saved-flows-client"
import { fetchSavedRound, listSavedRounds } from "../src/round/saved-rounds-client"
import { getFlowAccountStatus, noteFlowAccount, recordFlowRemovedFromAccount, resetFlowAccountStatus } from "../src/state/flowAccountStatus"
import type { Flow } from "../src/types/flow"

const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>()

function stub(status: number, body?: unknown, unreadable = false, headers: Record<string, string> = {}) {
  fetchMock.mockReset().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers(headers),
    json: async () => {
      if (unreadable) throw new SyntaxError("bad json")
      return body
    },
  } as Response)
  vi.stubGlobal("fetch", fetchMock)
}

afterEach(() => vi.unstubAllGlobals())

describe("listSavedFlows", () => {
  it("returns the summaries", async () => {
    const rows = [{ clientId: 1, label: "1AC", updatedAt: "t" }]
    stub(200, rows)
    expect(await listSavedFlows()).toEqual(rows)
    expect(fetchMock).toHaveBeenCalledWith("/api/flows")
  })

  it("is null when signed out", async () => {
    stub(401, { error: "no" })
    expect(await listSavedFlows()).toBeNull()
  })

  it("throws the server's message, or a default when the body is unreadable", async () => {
    stub(500, { error: "boom" })
    await expect(listSavedFlows()).rejects.toThrow("boom")
    stub(500, undefined, true)
    await expect(listSavedFlows()).rejects.toThrow("Failed to load your saved flows.")
  })
})

describe("the account a list names", () => {
  afterEach(() => resetFlowAccountStatus())

  it.each([
    ["listSavedFlows", () => listSavedFlows()],
    ["listSavedRounds", () => listSavedRounds()],
  ])("%s keeps another account's removals from applying", async (_name, list) => {
    const flow = { id: 1 } as Flow
    noteFlowAccount("alex")
    recordFlowRemovedFromAccount(flow)
    stub(200, [])
    await list()
    expect(getFlowAccountStatus(flow)).toBe("removed")
    stub(200, [], false, { "X-Account-Id": "sam" })
    await list()
    expect(getFlowAccountStatus(flow)).toBe("unknown")
  })
})

describe("fetchSavedFlow", () => {
  it("GETs the flow by client id from a custom endpoint", async () => {
    stub(200, { id: 7 })
    expect(await fetchSavedFlow(7, "/x/flows")).toEqual({ id: 7 })
    expect(fetchMock).toHaveBeenCalledWith("/x/flows/7")
  })

  it("is null for signed out and for not found", async () => {
    stub(401)
    expect(await fetchSavedFlow(7)).toBeNull()
    stub(404)
    expect(await fetchSavedFlow(7)).toBeNull()
  })

  it("throws on other failures", async () => {
    stub(500, {})
    await expect(fetchSavedFlow(7)).rejects.toThrow("Failed to load this saved flow.")
  })
})

describe("deleteSavedFlow", () => {
  it("DELETEs by client id", async () => {
    stub(200)
    await expect(deleteSavedFlow(7)).resolves.toBeUndefined()
    expect(fetchMock).toHaveBeenCalledWith("/api/flows/7", { method: "DELETE" })
  })

  it("throws the server's message, including for a 401", async () => {
    stub(401, { error: "Sign in first" })
    await expect(deleteSavedFlow(7)).rejects.toThrow("Sign in first")
    stub(500, {})
    await expect(deleteSavedFlow(7)).rejects.toThrow("Failed to remove this saved flow.")
  })
})

describe("listSavedRounds", () => {
  it("returns the summaries, or null when signed out", async () => {
    const rows = [{ clientId: 2, label: "Round 2" }]
    stub(200, rows)
    expect(await listSavedRounds()).toEqual(rows)
    expect(fetchMock).toHaveBeenCalledWith("/api/rounds")
    stub(401)
    expect(await listSavedRounds()).toBeNull()
  })

  it("throws on other failures", async () => {
    stub(503, {})
    await expect(listSavedRounds()).rejects.toThrow("Failed to load your saved rounds.")
    stub(503, { error: "maintenance" })
    await expect(listSavedRounds()).rejects.toThrow("maintenance")
  })
})

describe("fetchSavedRound", () => {
  it("returns the round, and null for signed out or not found", async () => {
    stub(200, { id: 4 })
    expect(await fetchSavedRound(4)).toEqual({ id: 4 })
    expect(fetchMock).toHaveBeenCalledWith("/api/rounds/4")
    stub(401)
    expect(await fetchSavedRound(4)).toBeNull()
    stub(404)
    expect(await fetchSavedRound(4)).toBeNull()
  })

  it("throws on other failures", async () => {
    stub(500, {})
    await expect(fetchSavedRound(4)).rejects.toThrow("Failed to load this saved round.")
  })
})
