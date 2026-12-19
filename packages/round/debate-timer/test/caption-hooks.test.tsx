// @vitest-environment jsdom
/**
 * @fileoverview The captions hooks, with the audio player mocked so each branch
 * (transcript refresh, active word, seek) is driven directly.
 */

import { createElement } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import { flush, mount, type Mounted } from "./helpers/mount"

const player = {
  duration: 10,
  isPlaying: false,
  isItemActive: vi.fn<(id: string) => boolean>(),
  play: vi.fn(),
  seek: vi.fn(),
}
let time = 0

vi.mock("../src/recorder/audio-player", () => ({
  useAudioPlayer: () => player,
  useAudioPlayerTime: () => time,
}))

import { useActiveCaptionIndex, useCaptionSeek, useCaptionWords } from "../src/recorder/caption-hooks"
import { SPOKEN_WORDS_EVENT, spokenTranscriptKey } from "../src/recorder/spoken-words-store"

let view: Mounted | undefined
let latest: unknown

function probe<T>(hook: () => T) {
  return createElement(() => {
    latest = hook()
    return null
  })
}

beforeEach(() => {
  localStorage.clear()
  time = 0
  player.isPlaying = false
  player.duration = 10
  player.isItemActive.mockReset()
  player.play.mockReset().mockResolvedValue(undefined)
  player.seek.mockReset()
})
afterEach(async () => {
  await view?.unmount()
  view = undefined
})

function save(name: string, text: string) {
  localStorage.setItem(spokenTranscriptKey(name), JSON.stringify({ text, updatedAt: 1 }))
}

describe("useCaptionWords", () => {
  it("returns no transcript and no words when nothing is saved", async () => {
    view = await mount(probe(() => useCaptionWords("1AC")))
    expect(latest).toEqual({ transcript: null, words: [] })
  })

  it("spreads saved words across the player's duration when no duration prop is given", async () => {
    save("1AC", "one two three four")
    view = await mount(probe(() => useCaptionWords("1AC")))
    const { words } = latest as { words: { start: number }[] }
    expect(words).toHaveLength(4)
    expect(words.at(-1)!.start).toBeLessThan(10)
  })

  it("prefers an explicit duration over the player's", async () => {
    save("1AC", "a b")
    view = await mount(probe(() => useCaptionWords("1AC", 100)))
    const { words } = latest as { words: { start: number }[] }
    expect(words[1].start).toBeGreaterThan(10)
  })

  it("reloads when its own speech is updated and ignores other speeches", async () => {
    view = await mount(probe(() => useCaptionWords("1AC")))
    save("1AC", "fresh words")
    save("2AC", "other")
    await flush(() => {
      window.dispatchEvent(new CustomEvent(SPOKEN_WORDS_EVENT, { detail: { speechName: "2AC" } }))
    })
    expect((latest as { words: unknown[] }).words).toHaveLength(0)
    await flush(() => {
      window.dispatchEvent(new CustomEvent(SPOKEN_WORDS_EVENT, { detail: { speechName: "1AC" } }))
    })
    expect((latest as { words: unknown[] }).words).toHaveLength(2)
  })

  it("survives an update event with no detail", async () => {
    view = await mount(probe(() => useCaptionWords("1AC")))
    await flush(() => {
      window.dispatchEvent(new Event(SPOKEN_WORDS_EVENT))
    })
    expect((latest as { transcript: unknown }).transcript).toBeNull()
  })

  it("stops listening after unmount", async () => {
    const remove = vi.spyOn(window, "removeEventListener")
    view = await mount(probe(() => useCaptionWords("1AC")))
    await view.unmount()
    view = undefined
    expect(remove).toHaveBeenCalledWith(SPOKEN_WORDS_EVENT, expect.any(Function))
    remove.mockRestore()
  })
})

describe("useActiveCaptionIndex", () => {
  const words = [
    { text: "a", start: 0, end: 1 },
    { text: "b", start: 2, end: 3 },
  ] as never

  it("is -1 when another track is loaded, regardless of time", async () => {
    player.isItemActive.mockReturnValue(false)
    time = 5
    view = await mount(probe(() => useActiveCaptionIndex(words, { id: "t" })))
    expect(latest).toBe(-1)
  })

  it("tracks the playback time on the active track", async () => {
    player.isItemActive.mockReturnValue(true)
    time = 2.5
    view = await mount(probe(() => useActiveCaptionIndex(words, { id: "t" })))
    expect(latest).toBe(1)
    expect(player.isItemActive).toHaveBeenCalledWith("t")
  })

  it("is -1 before the first word on the active track and for an empty list", async () => {
    player.isItemActive.mockReturnValue(true)
    time = -1
    view = await mount(probe(() => useActiveCaptionIndex(words, { id: "t" })))
    expect(latest).toBe(-1)
    await view.rerender(probe(() => useActiveCaptionIndex([], { id: "t" })))
    expect(latest).toBe(-1)
  })
})

describe("useCaptionSeek", () => {
  const track = { id: "t", src: "blob:/t" }

  it("loads an inactive track first, then seeks once it is playing", async () => {
    player.isItemActive.mockReturnValue(false)
    view = await mount(probe(() => useCaptionSeek(track)))
    await flush(async () => {
      ;(latest as (s: number) => void)(4)
    })
    expect(player.play).toHaveBeenCalledWith(track)
    expect(player.seek).toHaveBeenCalledWith(4)
  })

  it("does not seek an inactive track when playback fails to start", async () => {
    player.isItemActive.mockReturnValue(false)
    player.play.mockRejectedValue(new Error("nope"))
    view = await mount(probe(() => useCaptionSeek(track)))
    const unhandled = vi.fn()
    process.on("unhandledRejection", unhandled)
    await flush(async () => {
      ;(latest as (s: number) => void)(4)
    })
    process.off("unhandledRejection", unhandled)
    expect(player.seek).not.toHaveBeenCalled()
  })

  it("seeks immediately and resumes when the active track is paused", async () => {
    player.isItemActive.mockReturnValue(true)
    view = await mount(probe(() => useCaptionSeek(track)))
    await flush(async () => {
      ;(latest as (s: number) => void)(7)
    })
    expect(player.seek).toHaveBeenCalledWith(7)
    expect(player.play).toHaveBeenCalledWith()
  })

  it("seeks without restarting when the active track is already playing", async () => {
    player.isItemActive.mockReturnValue(true)
    player.isPlaying = true
    view = await mount(probe(() => useCaptionSeek(track)))
    await flush(async () => {
      ;(latest as (s: number) => void)(0)
    })
    expect(player.seek).toHaveBeenCalledWith(0)
    expect(player.play).not.toHaveBeenCalled()
  })
})
