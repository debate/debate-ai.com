/** @vitest-environment jsdom */
/** Settings → Privacy → Your saved round recordings: list, download and delete. */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test"

import { formatFileSize, SavedRecordingsBox } from "../../../src/components/settings/sections/SavedRecordingsBox"
import { bodyText, button, cleanup, clickAsync, flush, installDomShims, jsonResponse, mockFetch, mount, type Route } from "../../helpers/dom"

const GLENBROOKS = {
  roundId: "11",
  title: "Glenbrooks R3",
  savedAt: "2026-12-01T12:00:00.000Z",
  size: 31_400_000,
  clips: 2,
  audioKey: "round-recordings/alex/11/round.mp3",
  complete: true,
}
const PRACTICE = { ...GLENBROOKS, roundId: "practice", title: null, size: 500, clips: 0, audioKey: null, complete: false }

beforeAll(installDomShims)
beforeEach(() => vi.spyOn(window, "confirm").mockReturnValue(true))
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const LIST: Route = { match: "/api/round-recordings", method: "GET", respond: { recordings: [GLENBROOKS, PRACTICE] } }
const deleteButton = (name: string) => document.querySelector<HTMLButtonElement>(`button[aria-label='Delete the cloud copy of ${name}']`)!

async function show(routes: Route[]) {
  const mock = mockFetch(routes)
  mount(<SavedRecordingsBox signedIn />)
  await flush()
  return mock
}

describe("SavedRecordingsBox", () => {
  it("asks a signed-out reader to sign in and fetches nothing", async () => {
    const { calls } = mockFetch([])
    mount(<SavedRecordingsBox signedIn={false} />)
    await flush()
    expect(bodyText()).toContain("to see and delete the round recordings you saved to the cloud.")
    expect(calls).toEqual([])
  })

  it("lists each recording with what it holds", async () => {
    await show([LIST])
    const [round, practice] = Array.from(document.querySelectorAll("li"))
    expect(round.textContent).toContain("31 MB · 2 webcam clips")
    expect(round.textContent).not.toContain("didn't finish")
    expect(Array.from(round.querySelectorAll("a")).map((a) => a.getAttribute("href"))).toEqual([
      "/debate?roundId=11",
      "/api/round-recordings/file?key=round-recordings%2Falex%2F11%2Fround.mp3",
    ])
    expect(practice.textContent).toContain("Solo practice")
    expect(practice.textContent).toContain("1 KB · Upload didn't finish")
    expect(practice.querySelector("a")).toBeNull()
  })

  it("says when a recording's round isn't in the account", async () => {
    await show([{ ...LIST, respond: { recordings: [{ ...GLENBROOKS, title: null }] } }])
    expect(bodyText()).toContain("A round that isn't saved to your account")
  })

  it("tells an empty list from a failed load, which can be retried", async () => {
    await show([
      { ...LIST, respond: { error: "The server is busy." }, status: 503, once: true },
      { ...LIST, respond: { recordings: [] } },
    ])
    expect(bodyText()).toContain("Couldn't load your saved recordings. The server is busy.")
    expect(bodyText()).not.toContain("You have no recordings")
    await clickAsync(button("Try again"))
    expect(bodyText()).toContain("You have no recordings in the cloud.")
    expect(bodyText()).not.toContain("Couldn't load")
  })

  it("deletes only the chosen recording, after asking", async () => {
    const { calls } = await show([
      { ...LIST, once: true },
      { match: "roundId=11", method: "DELETE", respond: { deleted: 5 } },
      { ...LIST, respond: { recordings: [PRACTICE] } },
    ])
    vi.mocked(window.confirm).mockReturnValueOnce(false)
    await clickAsync(deleteButton("Glenbrooks R3"))
    expect(calls.filter((call) => call.method === "DELETE")).toEqual([])

    await clickAsync(deleteButton("Glenbrooks R3"))
    expect(calls.filter((call) => call.method === "DELETE").map((call) => call.url)).toEqual(["/api/round-recordings?roundId=11"])
    expect(bodyText()).not.toContain("Glenbrooks R3")
    expect(deleteButton("Solo practice").disabled).toBe(false)
  })

  it("keeps the recording listed and says so when the delete fails", async () => {
    await show([LIST, { match: "roundId=11", method: "DELETE", respond: () => jsonResponse({ error: "The server is busy." }, 503) }])
    await clickAsync(deleteButton("Glenbrooks R3"))
    expect(document.querySelector("[role=alert]")?.textContent).toContain("Couldn't confirm “Glenbrooks R3” was deleted. The server is busy.")
    expect(deleteButton("Glenbrooks R3").disabled).toBe(false)
  })
})

describe("formatFileSize", () => {
  it.each([[0, "1 KB"], [820_000, "820 KB"], [31_400_000, "31 MB"], [1_240_000_000, "1.2 GB"]])("%d is %s", (bytes, text) => {
    expect(formatFileSize(bytes)).toBe(text)
  })
})
