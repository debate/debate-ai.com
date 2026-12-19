// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vite-plus/test"
import {
  appendSpokenSegment,
  clearSpokenTranscript,
  loadSpokenTranscript,
  SPOKEN_WORDS_EVENT,
  spokenTranscriptKey,
} from "../src/recorder/spoken-words-store"

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
  vi.unstubAllGlobals()
})

describe("spoken-words-store edge cases", () => {
  it("returns null for a corrupt saved transcript or one without text", () => {
    localStorage.setItem(spokenTranscriptKey("1AC"), "{bad")
    expect(loadSpokenTranscript("1AC")).toBeNull()
    localStorage.setItem(spokenTranscriptKey("1AC"), JSON.stringify({ wordCount: 3 }))
    expect(loadSpokenTranscript("1AC")).toBeNull()
  })

  it("derives the word count and drops malformed segments when loading", () => {
    localStorage.setItem(
      spokenTranscriptKey("1AC"),
      JSON.stringify({
        text: "one two three",
        segments: [{ text: "ok", start: 0, end: 1 }, { text: 5, start: 0, end: 1 }, null, { text: "x", start: "a", end: 1 }],
      }),
    )
    expect(loadSpokenTranscript("1AC")).toEqual({
      speechName: "1AC",
      text: "one two three",
      wordCount: 3,
      updatedAt: "",
      segments: [{ text: "ok", start: 0, end: 1 }],
    })
  })

  it("stores timed segments, clamps an end before the start, and carries earlier segments forward", () => {
    appendSpokenSegment("1AC", "first part", { start: 2, end: 1 })
    const next = appendSpokenSegment("1AC", "second", undefined)
    expect(next?.text).toBe("first part second")
    expect(next?.wordCount).toBe(3)
    expect(next?.segments).toEqual([{ text: "first part", start: 2, end: 2 }])
  })

  it("ignores a blank segment and returns what was already saved", () => {
    expect(appendSpokenSegment("1AC", "   ")).toBeNull()
    appendSpokenSegment("1AC", "hello")
    expect(appendSpokenSegment("1AC", "  ")?.text).toBe("hello")
  })

  it("keeps the previous transcript when the write fails", () => {
    appendSpokenSegment("1AC", "hello")
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota")
    })
    const result = appendSpokenSegment("1AC", "world")
    expect(result?.text).toBe("hello")
    expect(warn).toHaveBeenCalledWith("Could not save spoken transcript:", expect.any(Error))
  })

  it("notifies listeners on append and clear, and works with storage unavailable", () => {
    const seen: string[] = []
    const onEvent = (e: Event) => seen.push((e as CustomEvent).detail.speechName)
    window.addEventListener(SPOKEN_WORDS_EVENT, onEvent)
    appendSpokenSegment("1AC", "hello")
    clearSpokenTranscript("1AC")
    window.removeEventListener(SPOKEN_WORDS_EVENT, onEvent)
    expect(seen).toEqual(["1AC", "1AC"])
    expect(loadSpokenTranscript("1AC")).toBeNull()

    vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
      throw new Error("denied")
    })
    expect(loadSpokenTranscript("1AC")).toBeNull()
    expect(() => clearSpokenTranscript("1AC")).not.toThrow()
  })
})
