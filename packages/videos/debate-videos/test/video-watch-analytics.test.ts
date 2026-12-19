import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import {
  VIDEO_WATCH_PROGRESS_EVENT,
  emitVideoWatchProgress,
} from "../src/state/videoWatchAnalytics"
import {
  recordWatchProgress,
  resetWatchHistoryCache,
} from "../src/state/videoWatchHistory"
import { resetPaidVideoWatchXp } from "../src/state/videoWatchXp"
import { setToolRecordSyncEnabled } from "@debate-ai/research-evidence/src/account-sync/tool-record-mirror"

/** Minimal localStorage — this package's Vitest project uses the node environment. */
function installLocalStorage(): void {
  const store = new Map<string, string>()
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
    clear: () => store.clear(),
  })
}

/** Enough of `window` for CustomEvent dispatch + listeners. */
function installWindow(): {
  addEventListener: (type: string, listener: EventListener) => void
  removeEventListener: (type: string, listener: EventListener) => void
  dispatchEvent: (event: Event) => boolean
} {
  const listeners = new Map<string, Set<EventListener>>()
  const win = {
    addEventListener(type: string, listener: EventListener) {
      if (!listeners.has(type)) listeners.set(type, new Set())
      listeners.get(type)!.add(listener)
    },
    removeEventListener(type: string, listener: EventListener) {
      listeners.get(type)?.delete(listener)
    },
    dispatchEvent(event: Event) {
      for (const listener of listeners.get(event.type) ?? []) listener(event)
      return true
    },
  }
  vi.stubGlobal("window", win)
  vi.stubGlobal(
    "CustomEvent",
    class CustomEvent<T> extends Event {
      detail: T
      constructor(type: string, init?: CustomEventInit & { detail?: T }) {
        super(type, init)
        this.detail = (init?.detail as T) ?? (undefined as T)
      }
    },
  )
  return win
}

beforeEach(() => {
  installLocalStorage()
  installWindow()
  resetWatchHistoryCache()
  resetPaidVideoWatchXp()
})

afterEach(() => {
  setToolRecordSyncEnabled(false)
  vi.unstubAllGlobals()
})

describe("emitVideoWatchProgress", () => {
  it("dispatches the progress event with the detail payload", () => {
    const handler = vi.fn()
    window.addEventListener(VIDEO_WATCH_PROGRESS_EVENT, handler)
    emitVideoWatchProgress({
      videoId: "vid-1",
      positionSeconds: 40,
      previousPositionSeconds: 10,
      durationSeconds: 1200,
      title: "Finals",
    })
    expect(handler).toHaveBeenCalledTimes(1)
    expect(handler.mock.calls[0][0].detail).toEqual({
      videoId: "vid-1",
      positionSeconds: 40,
      previousPositionSeconds: 10,
      durationSeconds: 1200,
      title: "Finals",
    })
  })

  it("is a no-op for an empty video id", () => {
    const handler = vi.fn()
    window.addEventListener(VIDEO_WATCH_PROGRESS_EVENT, handler)
    emitVideoWatchProgress({
      videoId: " ",
      positionSeconds: 10,
      previousPositionSeconds: 0,
      durationSeconds: 0,
      title: "",
    })
    expect(handler).not.toHaveBeenCalled()
  })
})

describe("recordWatchProgress analytics emit", () => {
  it("emits progress after a successful history write", () => {
    const handler = vi.fn()
    window.addEventListener(VIDEO_WATCH_PROGRESS_EVENT, handler)

    recordWatchProgress({
      videoId: "vid-9",
      positionSeconds: 25,
      durationSeconds: 900,
      title: "Octas",
      flush: true,
    })

    expect(handler).toHaveBeenCalledTimes(1)
    expect(handler.mock.calls[0][0].detail).toEqual(
      expect.objectContaining({
        videoId: "vid-9",
        positionSeconds: 25,
        previousPositionSeconds: 0,
        durationSeconds: 900,
        title: "Octas",
      }),
    )

    recordWatchProgress({
      videoId: "vid-9",
      positionSeconds: 45,
      durationSeconds: 900,
      title: "Octas",
      flush: true,
    })
    expect(handler).toHaveBeenCalledTimes(2)
    expect(handler.mock.calls[1][0].detail.previousPositionSeconds).toBe(25)
  })
})
