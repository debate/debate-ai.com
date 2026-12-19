// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vite-plus/test"
import { buildCaptionWords } from "../src/recorder/speech-captions"
import {
  buildTranscriptLines,
  loadTranscriptSections,
  parseTranscriptSections,
  requestTranscriptSections,
  saveTranscriptSections,
} from "../src/recorder/transcript-sections"

const words = buildCaptionWords({
  text: "",
  segments: [
    { text: "Framework first. Weigh util.", start: 0, end: 4 },
    { text: "Contention one is the economy", start: 4, end: 10 },
  ],
})
const lines = buildTranscriptLines(words)

afterEach(() => {
  localStorage.clear()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe("parseTranscriptSections rejects unusable replies", () => {
  it("returns null when the JSON inside the brackets is invalid", () => {
    expect(parseTranscriptSections("[not json]", lines)).toBeNull()
  })

  it("returns null when the brackets hold a non-array shape", () => {
    expect(parseTranscriptSections('{"a": [1]} ]', lines)).toBeNull()
  })

  it("ignores non-object items, blank titles and bad line numbers", () => {
    const reply = JSON.stringify([
      null,
      "text",
      { title: "   ", line: 1 },
      { title: 5, line: 1 },
      { title: "Fractional", line: 1.5 },
      { title: "Negative", line: -1 },
      { title: "Past end", line: 99 },
    ])
    expect(parseTranscriptSections(reply, lines)).toBeNull()
  })

  it("keeps the first title for a duplicate line and anchors the first section at the top", () => {
    const reply = `Here you go: ${JSON.stringify([
      { title: "Economy", line: 2 },
      { title: " Duplicate ", line: 2 },
      { title: "Weighing", line: 1 },
    ])}`
    expect(parseTranscriptSections(reply, lines)).toEqual([
      { title: "Weighing", wordIndex: lines[0].wordIndex, start: lines[0].start },
      { title: "Economy", wordIndex: lines[2].wordIndex, start: lines[2].start },
    ])
  })

  it("returns null when there are no transcript lines", () => {
    expect(parseTranscriptSections('[{"title":"A","line":0}]', [])).toBeNull()
  })
})

describe("requestTranscriptSections errors", () => {
  it("refuses an empty transcript without calling the network", async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal("fetch", fetchMock)
    await expect(requestTranscriptSections("1AC", [])).rejects.toThrow("no transcript")
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("surfaces the proxy's error message", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "Sign in to use AI features." }), { status: 401 })))
    await expect(requestTranscriptSections("1AC", words)).rejects.toThrow("Sign in to use AI features.")
  })

  it("falls back to the status when the error body isn't JSON", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("<html>bad gateway</html>", { status: 502 })))
    await expect(requestTranscriptSections("1AC", words)).rejects.toThrow("AI sections request failed (502).")
  })

  it("falls back to the status when the error JSON has no message", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("null", { status: 500 })))
    await expect(requestTranscriptSections("1AC", words)).rejects.toThrow("(500)")
  })

  it("rejects a reply that can't be read as sections, including a missing text field", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({}), { status: 200 })))
    await expect(requestTranscriptSections("1AC", words)).rejects.toThrow("couldn't be read as sections")
  })

  it("posts to a custom endpoint and returns parsed sections", async () => {
    const fetchMock = vi.fn(async (_url: string) => new Response(JSON.stringify({ text: '[{"title":"Intro","line":0}]' }), { status: 200 }))
    vi.stubGlobal("fetch", fetchMock)
    const sections = await requestTranscriptSections("1AC", words, "/custom")
    expect(sections).toEqual([{ title: "Intro", wordIndex: 0, start: 0 }])
    expect(fetchMock.mock.calls[0][0]).toBe("/custom")
  })
})

describe("transcript section cache", () => {
  it("returns null for a corrupt, stale or malformed cache entry", () => {
    expect(loadTranscriptSections("1AC", "v1")).toBeNull()
    localStorage.setItem("debate-transcript-sections-1AC", "{bad")
    expect(loadTranscriptSections("1AC", "v1")).toBeNull()
    localStorage.setItem("debate-transcript-sections-1AC", JSON.stringify({ version: "v1", sections: "nope" }))
    expect(loadTranscriptSections("1AC", "v1")).toBeNull()
    saveTranscriptSections("1AC", "v1", [{ title: "A", wordIndex: 0, start: 0 }])
    expect(loadTranscriptSections("1AC", "v2")).toBeNull()
    expect(loadTranscriptSections("1AC", "v1")).toEqual([{ title: "A", wordIndex: 0, start: 0 }])
  })

  it("does not throw when storage rejects the write", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota")
    })
    expect(() => saveTranscriptSections("1AC", "v1", [])).not.toThrow()
  })
})
