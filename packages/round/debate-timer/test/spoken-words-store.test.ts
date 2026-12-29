import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import {
  appendSpokenSegment,
  clearSpokenTranscript,
  hasSpeechRecording,
  loadSpeechRecording,
  loadSpokenTranscript,
  loadSpokenWordCount,
  removeSpeechRecording,
  SPOKEN_WORDS_EVENT,
  speechRecordingKey,
  spokenTranscriptKey,
} from "../src/recorder/spoken-words-store"

describe("spoken-words-store", () => {
  let store: Map<string, string>
  let dispatched: string[]

  beforeEach(() => {
    store = new Map()
    dispatched = []
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    })
    vi.stubGlobal("window", { dispatchEvent: (e: Event) => void dispatched.push(e.type) })
    vi.stubGlobal("CustomEvent", class extends Event {
      detail: unknown
      constructor(type: string, init?: { detail?: unknown }) {
        super(type)
        this.detail = init?.detail
      }
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("starts at zero", () => {
    expect(loadSpokenWordCount("1AC")).toBe(0)
    expect(loadSpokenTranscript("1AC")).toBeNull()
  })

  it("appends recognized segments and counts their words", () => {
    appendSpokenSegment("1AC", "I affirm the resolution")
    appendSpokenSegment("1AC", "  observation one  ")
    expect(loadSpokenTranscript("1AC")?.text).toBe("I affirm the resolution observation one")
    expect(loadSpokenWordCount("1AC")).toBe(6)
    expect(dispatched).toEqual([SPOKEN_WORDS_EVENT, SPOKEN_WORDS_EVENT])
  })

  it("ignores blank segments and keeps speeches separate", () => {
    appendSpokenSegment("1AC", "one two")
    appendSpokenSegment("1AC", "   ")
    appendSpokenSegment("1NC", "three")
    expect(loadSpokenWordCount("1AC")).toBe(2)
    expect(loadSpokenWordCount("1NC")).toBe(1)
  })

  it("clears a speech's transcript", () => {
    appendSpokenSegment("2AC", "words here")
    clearSpokenTranscript("2AC")
    expect(store.has(spokenTranscriptKey("2AC"))).toBe(false)
    expect(loadSpokenWordCount("2AC")).toBe(0)
  })

  it("tolerates corrupt storage", () => {
    store.set(spokenTranscriptKey("1AR"), "{not json")
    expect(loadSpokenWordCount("1AR")).toBe(0)
  })

  it("keeps timed segments for captions when timing is given", () => {
    appendSpokenSegment("1AC", "hello there", { start: 0, end: 2 })
    appendSpokenSegment("1AC", "general kenobi", { start: 2, end: 5 })
    expect(loadSpokenTranscript("1AC")?.segments).toEqual([
      { text: "hello there", start: 0, end: 2 },
      { text: "general kenobi", start: 2, end: 5 },
    ])
  })

  it("stores no segments for untimed appends", () => {
    appendSpokenSegment("1NC", "no timing")
    expect(loadSpokenTranscript("1NC")?.segments).toBeUndefined()
  })

  describe("round-scoped transcripts", () => {
    it("scopes keys under `debate-spoken-{roundId}:{speechName}`", () => {
      expect(spokenTranscriptKey("1AC", "r7")).toBe("debate-spoken-r7:1AC")
      expect(spokenTranscriptKey("1AC")).toBe("debate-spoken-1AC")
    })

    it("writes scoped transcripts to the round's key", () => {
      appendSpokenSegment("1AC", "I affirm", undefined, "r7")
      expect(store.has(spokenTranscriptKey("1AC", "r7"))).toBe(true)
      expect(store.has(spokenTranscriptKey("1AC"))).toBe(false)
      expect(loadSpokenTranscript("1AC", "r7")?.text).toBe("I affirm")
      expect(loadSpokenTranscript("1AC")).toBeNull()
    })

    it("falls back to the unscoped legacy transcript", () => {
      appendSpokenSegment("1AC", "legacy words")
      expect(loadSpokenTranscript("1AC", "r7")?.text).toBe("legacy words")
      expect(loadSpokenWordCount("1AC", "r7")).toBe(2)
    })

    it("keeps each round's transcript separate", () => {
      appendSpokenSegment("1AC", "one", undefined, "r7")
      appendSpokenSegment("1AC", "two words", undefined, "r9")
      expect(loadSpokenTranscript("1AC", "r7")?.text).toBe("one")
      expect(loadSpokenTranscript("1AC", "r9")?.text).toBe("two words")
    })

    it("resumes appends onto this round's transcript", () => {
      appendSpokenSegment("1AC", "one two", undefined, "r7")
      appendSpokenSegment("1AC", "three four", undefined, "r7")
      expect(loadSpokenTranscript("1AC", "r7")?.text).toBe("one two three four")
      expect(loadSpokenTranscript("1AC")).toBeNull()
    })

    it("clears only this round's transcript", () => {
      appendSpokenSegment("1AC", "one two", undefined, "r7")
      clearSpokenTranscript("1AC", "r7")
      expect(store.has(spokenTranscriptKey("1AC", "r7"))).toBe(false)
      expect(store.has(spokenTranscriptKey("1AC"))).toBe(false)
      expect(loadSpokenWordCount("1AC", "r7")).toBe(0)
    })
  })
})
