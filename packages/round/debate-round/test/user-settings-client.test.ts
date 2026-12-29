import { afterEach, describe, expect, it, vi } from "vite-plus/test"
import {
  fetchUserSettings,
  saveFavoriteToolOp,
  saveNewsLikedOp,
  saveNewsReadOp,
  saveOutlineFilterPresetOp,
  saveRecentToolOp,
  saveUserSettings,
  saveWordLimitPresetOp,
} from "../src/round/user-settings-client"

function respond(status: number, body?: unknown, rawBody?: string) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => {
      if (rawBody !== undefined) throw new SyntaxError("bad json")
      return body
    },
  } as Response
}

const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>()

function stub(response: Response) {
  fetchMock.mockReset().mockResolvedValue(response)
  vi.stubGlobal("fetch", fetchMock)
}

afterEach(() => vi.unstubAllGlobals())

describe("fetchUserSettings", () => {
  it("returns the saved settings", async () => {
    stub(respond(200, { theme: "dark" }))
    expect(await fetchUserSettings()).toEqual({ theme: "dark" })
    expect(fetchMock).toHaveBeenCalledWith("/api/settings")
  })

  it("names the account that answered when the server says which", async () => {
    stub(Response.json({ theme: "dark" }, { headers: { "X-Account-Id": "u1" } }))
    expect(await fetchUserSettings()).toEqual({ theme: "dark", accountId: "u1" })
  })

  it("resolves to null, not an error, when signed out", async () => {
    stub(respond(401, { error: "Unauthorized" }))
    expect(await fetchUserSettings()).toBeNull()
  })

  it("throws the server's error message on other failures", async () => {
    stub(respond(500, { error: "D1 is down" }))
    await expect(fetchUserSettings()).rejects.toThrow("D1 is down")
  })

  it("falls back to a generic message when the error body is missing or unreadable", async () => {
    stub(respond(500, {}))
    await expect(fetchUserSettings()).rejects.toThrow("Failed to load account settings.")
    stub(respond(502, undefined, "<html>"))
    await expect(fetchUserSettings()).rejects.toThrow("Failed to load account settings.")
  })

  it("uses a custom endpoint", async () => {
    stub(respond(200, {}))
    await fetchUserSettings("/other")
    expect(fetchMock).toHaveBeenCalledWith("/other")
  })
})

describe("save operations", () => {
  const ops: [string, (endpoint?: string) => Promise<unknown>, unknown][] = [
    ["saveUserSettings", (e) => saveUserSettings({ theme: "dark" } as never, e), { theme: "dark" }],
    ["saveFavoriteToolOp", (e) => saveFavoriteToolOp({ addFavoriteTool: "timer" } as never, e), { addFavoriteTool: "timer" }],
    ["saveRecentToolOp", (e) => saveRecentToolOp({ recordRecentTool: "flow" }, e), { recordRecentTool: "flow" }],
    [
      "saveWordLimitPresetOp",
      (e) => saveWordLimitPresetOp({ removeWordLimitPreset: "AC" } as never, e),
      { removeWordLimitPreset: "AC" },
    ],
    [
      "saveOutlineFilterPresetOp",
      (e) => saveOutlineFilterPresetOp({ removeOutlineFilterPreset: "x" } as never, e),
      { removeOutlineFilterPreset: "x" },
    ],
    ["saveNewsReadOp", (e) => saveNewsReadOp({ recordNewsRead: "n1" }, e), { recordNewsRead: "n1" }],
    ["saveNewsLikedOp", (e) => saveNewsLikedOp({ addNewsLiked: "n1" }, e), { addNewsLiked: "n1" }],
    ["saveNewsLikedOp (unlike)", (e) => saveNewsLikedOp({ removeNewsLiked: "n1" }, e), { removeNewsLiked: "n1" }],
  ]

  it.each(ops)("%s PUTs its patch as JSON and returns the merged settings", async (_name, call, patch) => {
    stub(respond(200, { merged: true }))
    expect(await call()).toEqual({ merged: true })
    expect(fetchMock).toHaveBeenCalledWith("/api/settings", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(patch),
    })
  })

  it.each(ops)("%s honours a custom endpoint", async (_name, call) => {
    stub(respond(200, {}))
    await call("/elsewhere")
    expect(fetchMock.mock.calls[0][0]).toBe("/elsewhere")
  })

  it.each(ops)("%s throws the server's message when the save is refused", async (_name, call) => {
    stub(respond(400, { error: "Invalid patch" }))
    await expect(call()).rejects.toMatchObject({ message: "Invalid patch", status: 400 })
  })

  it("throws a generic message when the refusal has no readable body", async () => {
    stub(respond(401, undefined, "nope"))
    await expect(saveUserSettings({})).rejects.toThrow("Failed to save account settings.")
  })
})
