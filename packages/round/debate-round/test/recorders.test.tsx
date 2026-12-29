// @vitest-environment jsdom
/**
 * @fileoverview The screen recorder (`useScreenRecorder`) and the webcam-room
 * recorder (`useRoomSpeechRecorder`): both follow the speech timer's
 * start/stop events, drive `MediaRecorder` and save clips through
 * `@debate-ai/timer`'s `saveClip`. `MediaRecorder`, `getDisplayMedia` and the
 * clip store are faked; the hooks, events and bookkeeping are real.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"

const timer = vi.hoisted(() => ({
  saveClip: vi.fn(async () => {}),
  readRecordScreen: vi.fn(() => false),
  writeRecordScreen: vi.fn(),
}))

vi.mock("@debate-ai/timer", () => ({
  saveClip: timer.saveClip,
  readRecordScreen: timer.readRecordScreen,
  writeRecordScreen: timer.writeRecordScreen,
  RECORD_SCREEN_EVENT: "debate-record-screen-changed",
  RECORDING_STOPPED_EVENT: "debate-recording-stopped",
}))

import { useScreenRecorder } from "../src/webcam/useScreenRecorder"
import { useRoomSpeechRecorder } from "../src/webcam/useRoomSpeechRecorder"
import { cleanup, flush, renderHook, run } from "./dom-helpers"

class FakeRecorder {
  static instances: FakeRecorder[] = []
  state: "inactive" | "recording" = "inactive"
  mimeType = "video/webm;codecs=vp8"
  ondataavailable: ((e: { data: Blob }) => void) | null = null
  onstop: (() => void | Promise<void>) | null = null
  startedWith: number | undefined
  constructor(
    public stream: unknown,
    public options: unknown,
  ) {
    FakeRecorder.instances.push(this)
  }
  start(timeslice?: number) {
    this.startedWith = timeslice
    this.state = "recording"
  }
  stop() {
    this.state = "inactive"
    void this.onstop?.()
  }
  emit(size: number) {
    this.ondataavailable?.({ data: new Blob([new Uint8Array(size)]) })
  }
}

const makeStream = (videoTracks = 1) => {
  const stops: ReturnType<typeof vi.fn>[] = []
  const tracks = Array.from({ length: videoTracks }, () => {
    const stop = vi.fn()
    stops.push(stop)
    return { stop }
  })
  return { stream: { getTracks: () => tracks, getVideoTracks: () => tracks } as unknown as MediaStream, stops }
}

const dispatch = (name: string, detail?: unknown) =>
  run(() => {
    window.dispatchEvent(new CustomEvent(name, { detail }))
  })

beforeEach(() => {
  FakeRecorder.instances = []
  timer.saveClip.mockReset().mockResolvedValue(undefined)
  timer.readRecordScreen.mockReset().mockReturnValue(false)
  timer.writeRecordScreen.mockReset()
  vi.stubGlobal("MediaRecorder", FakeRecorder)
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  delete (navigator as { mediaDevices?: unknown }).mediaDevices
})

function stubDisplayMedia(impl: () => Promise<MediaStream>) {
  const getDisplayMedia = vi.fn(impl)
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getDisplayMedia } })
  return getDisplayMedia
}

describe("useScreenRecorder", () => {
  it("starts from the stored preference and persists changes", async () => {
    timer.readRecordScreen.mockReturnValue(true)
    const hook = await renderHook(() => useScreenRecorder("1AC"))
    expect(hook.result.current.recordScreen).toBe(true)
    await run(() => hook.result.current.setRecordScreen(false))
    expect(timer.writeRecordScreen).toHaveBeenCalledWith(false)
    expect(hook.result.current.recordScreen).toBe(false)
  })

  it("follows the setting changing elsewhere", async () => {
    const hook = await renderHook(() => useScreenRecorder("1AC"))
    timer.readRecordScreen.mockReturnValue(true)
    await dispatch("debate-record-screen-changed")
    expect(hook.result.current.recordScreen).toBe(true)
  })

  it("ignores a speech start while screen recording is off", async () => {
    const getDisplayMedia = stubDisplayMedia(async () => makeStream().stream)
    await renderHook(() => useScreenRecorder("1AC"))
    await dispatch("debate-recording-started", { speechName: "1AC" })
    expect(getDisplayMedia).not.toHaveBeenCalled()
  })

  it("ignores a speech start with no speech name", async () => {
    timer.readRecordScreen.mockReturnValue(true)
    const getDisplayMedia = stubDisplayMedia(async () => makeStream().stream)
    await renderHook(() => useScreenRecorder("1AC"))
    await dispatch("debate-recording-started", {})
    expect(getDisplayMedia).not.toHaveBeenCalled()
  })

  it("captures a window when a speech starts and saves the clip when it stops", async () => {
    timer.readRecordScreen.mockReturnValue(true)
    const { stream, stops } = makeStream()
    stubDisplayMedia(async () => stream)
    const hook = await renderHook(() => useScreenRecorder("1AC"))

    await dispatch("debate-recording-started", { speechName: "1AC" })
    await flush()
    expect(hook.result.current.isScreenRecording).toBe(true)
    expect(hook.result.current.awaitingSelection).toBe(false)
    const recorder = FakeRecorder.instances[0]
    expect(recorder.startedWith).toBe(1000)
    expect(recorder.options).toEqual({ videoBitsPerSecond: 500_000 })

    recorder.emit(10)
    recorder.emit(0)
    await dispatch("debate-recording-stopped", { speechName: "1AC" })
    await flush()
    expect(hook.result.current.isScreenRecording).toBe(false)
    expect(timer.saveClip).toHaveBeenCalledTimes(1)
    const [speech, label, blob] = timer.saveClip.mock.calls[0] as unknown as [string, string, Blob]
    expect([speech, label]).toEqual(["1AC", "Screen"])
    expect(blob.size).toBe(10)
    expect(blob.type).toBe("video/webm;codecs=vp8")
    expect(stops[0]).toHaveBeenCalled()
  })

  it("saves the clip under the round being recorded, also for a window picked before the speech or by hand", async () => {
    timer.readRecordScreen.mockReturnValue(true)
    let allow = true
    stubDisplayMedia(async () => {
      if (!allow) throw new Error("NotAllowedError")
      return makeStream().stream
    })
    const hook = await renderHook(() => useScreenRecorder("1AC"))
    const stopAndReadRound = async () => {
      FakeRecorder.instances.at(-1)!.emit(5)
      await dispatch("debate-recording-stopped", { speechName: "1AC" })
      await flush()
      return (timer.saveClip.mock.calls.at(-1) as unknown[])[3]
    }

    await dispatch("debate-recording-started", { speechName: "1AC", roundId: "7" })
    expect(await stopAndReadRound()).toBe("7")

    // Picked before the speech: the last speech's round must not stick to it.
    await run(() => hook.result.current.selectWindow())
    await dispatch("debate-recording-started", { speechName: "1AC", roundId: "8" })
    expect(await stopAndReadRound()).toBe("8")

    allow = false
    await dispatch("debate-recording-started", { speechName: "1AC", roundId: "9" })
    allow = true
    await run(() => hook.result.current.selectWindow())
    expect(await stopAndReadRound()).toBe("9")

    await run(() => hook.result.current.selectWindow())
    expect(await stopAndReadRound()).toBeUndefined()
  })

  it("does not save an empty recording, and survives a failing clip store", async () => {
    timer.readRecordScreen.mockReturnValue(true)
    stubDisplayMedia(async () => makeStream().stream)
    await renderHook(() => useScreenRecorder("1AC"))
    await dispatch("debate-recording-started", { speechName: "1AC" })
    await dispatch("debate-recording-stopped", { speechName: "1AC" })
    await flush()
    expect(timer.saveClip).not.toHaveBeenCalled()

    timer.saveClip.mockRejectedValue(new Error("no idb"))
    await dispatch("debate-recording-started", { speechName: "1NC" })
    FakeRecorder.instances.at(-1)!.emit(5)
    await dispatch("debate-recording-stopped", { speechName: "1NC" })
    await flush()
    expect(timer.saveClip).toHaveBeenCalledTimes(1)
  })

  it("keeps a running capture for the same speech and replaces it for another speech", async () => {
    timer.readRecordScreen.mockReturnValue(true)
    const getDisplayMedia = stubDisplayMedia(async () => makeStream().stream)
    await renderHook(() => useScreenRecorder("1AC"))
    await dispatch("debate-recording-started", { speechName: "1AC" })
    await dispatch("debate-recording-started", { speechName: "1AC" })
    expect(getDisplayMedia).toHaveBeenCalledTimes(1)

    await dispatch("debate-recording-started", { speechName: "1NC" })
    await flush()
    expect(getDisplayMedia).toHaveBeenCalledTimes(2)
    expect(FakeRecorder.instances[0].state).toBe("inactive")
    expect(FakeRecorder.instances[1].state).toBe("recording")
  })

  it("ignores a stop for a different speech", async () => {
    timer.readRecordScreen.mockReturnValue(true)
    stubDisplayMedia(async () => makeStream().stream)
    const hook = await renderHook(() => useScreenRecorder("1AC"))
    await dispatch("debate-recording-started", { speechName: "1AC" })
    await dispatch("debate-recording-stopped", { speechName: "2AC" })
    await dispatch("debate-recording-stopped", {})
    expect(hook.result.current.isScreenRecording).toBe(true)
  })

  it("asks the user to pick a window when the browser blocks automatic capture, then records on selectWindow", async () => {
    timer.readRecordScreen.mockReturnValue(true)
    let allow = false
    const { stream } = makeStream()
    stubDisplayMedia(async () => {
      if (!allow) throw new Error("NotAllowedError")
      return stream
    })
    const hook = await renderHook(() => useScreenRecorder("2AC"))
    await dispatch("debate-recording-started", { speechName: "2AC" })
    await flush()
    expect(hook.result.current.awaitingSelection).toBe(true)
    expect(hook.result.current.isScreenRecording).toBe(false)

    allow = true
    await run(() => hook.result.current.selectWindow())
    expect(hook.result.current.awaitingSelection).toBe(false)
    expect(hook.result.current.isScreenRecording).toBe(true)

    await run(() => hook.result.current.stopRecording())
    expect(hook.result.current.isScreenRecording).toBe(false)
    expect(FakeRecorder.instances[0].state).toBe("inactive")
  })

  it("clears the pending selection when the user cancels the picker or the browser has no screen capture", async () => {
    timer.readRecordScreen.mockReturnValue(true)
    stubDisplayMedia(async () => {
      throw new Error("cancelled")
    })
    const hook = await renderHook(() => useScreenRecorder("2AC"))
    await dispatch("debate-recording-started", { speechName: "2AC" })
    expect(hook.result.current.awaitingSelection).toBe(true)
    await run(() => hook.result.current.selectWindow())
    expect(hook.result.current.awaitingSelection).toBe(false)

    delete (navigator as { mediaDevices?: unknown }).mediaDevices
    await dispatch("debate-recording-started", { speechName: "3AC" })
    await run(() => hook.result.current.selectWindow())
    expect(hook.result.current.awaitingSelection).toBe(false)
    expect(FakeRecorder.instances).toHaveLength(0)
  })

  it("stops capturing when the preference is turned off, and when unmounted", async () => {
    timer.readRecordScreen.mockReturnValue(true)
    const { stream, stops } = makeStream()
    stubDisplayMedia(async () => stream)
    const hook = await renderHook(() => useScreenRecorder("1AC"))
    await dispatch("debate-recording-started", { speechName: "1AC" })
    await run(() => hook.result.current.setRecordScreen(false))
    expect(hook.result.current.isScreenRecording).toBe(false)
    expect(stops[0]).toHaveBeenCalled()

    timer.readRecordScreen.mockReturnValue(true)
    const second = makeStream()
    stubDisplayMedia(async () => second.stream)
    const other = await renderHook(() => useScreenRecorder("1AC"))
    await dispatch("debate-recording-started", { speechName: "1AC" })
    other.unmount()
    expect(second.stops[0]).toHaveBeenCalled()
  })
})

describe("useRoomSpeechRecorder", () => {
  const participant = (id: string, name: string, stream: MediaStream | null) => ({ id, name, stream }) as never

  it("records each participant's camera for a video speech and saves one clip per person", async () => {
    const a = makeStream()
    const b = makeStream()
    await renderHook(() => useRoomSpeechRecorder([participant("p1", "Alice", a.stream), participant("p2", "Bob", b.stream), participant("p3", "Idle", null)]))
    await dispatch("debate-recording-started", { speechName: "1AC", video: true, roundId: "7" })
    expect(FakeRecorder.instances).toHaveLength(2)
    FakeRecorder.instances[0].emit(4)
    FakeRecorder.instances[1].emit(7)
    await dispatch("debate-recording-stopped", { speechName: "1AC" })
    await flush()
    expect(timer.saveClip).toHaveBeenCalledTimes(2)
    const saved = (timer.saveClip.mock.calls as unknown as Array<[string, string, Blob, string]>).map(([s, n, blob, round]) => [s, n, blob.size, round])
    expect(saved).toEqual([
      ["1AC", "Alice", 4, "7"],
      ["1AC", "Bob", 7, "7"],
    ])
  })

  it("records nothing unless the speech is recorded with video", async () => {
    const a = makeStream()
    await renderHook(() => useRoomSpeechRecorder([participant("p1", "Alice", a.stream)]))
    await dispatch("debate-recording-started", { speechName: "1AC", video: false })
    await dispatch("debate-recording-started", { speechName: "1AC" })
    expect(FakeRecorder.instances).toHaveLength(0)
  })

  it("skips streams without video and a clip with no data", async () => {
    const audioOnly = makeStream(0)
    const video = makeStream()
    await renderHook(() => useRoomSpeechRecorder([participant("a", "Audio", audioOnly.stream), participant("v", "Video", video.stream)]))
    await dispatch("debate-recording-started", { speechName: "1AC", video: true })
    expect(FakeRecorder.instances).toHaveLength(1)
    await dispatch("debate-recording-stopped", { speechName: "1AC" })
    expect(timer.saveClip).not.toHaveBeenCalled()
  })

  it("starts recording someone who joins mid-speech, once", async () => {
    const a = makeStream()
    const hook = await renderHook((p: unknown[]) => useRoomSpeechRecorder(p as never), [participant("p1", "Alice", a.stream)])
    await dispatch("debate-recording-started", { speechName: "1AC", video: true })
    expect(FakeRecorder.instances).toHaveLength(1)

    const b = makeStream()
    await hook.rerender([participant("p1", "Alice", a.stream), participant("p2", "Bob", b.stream)])
    expect(FakeRecorder.instances).toHaveLength(2)
    await hook.rerender([participant("p1", "Alice", a.stream), participant("p2", "Bob", b.stream)])
    expect(FakeRecorder.instances).toHaveLength(2)
  })

  it("does not record participants who arrive when no speech is being recorded", async () => {
    const hook = await renderHook((p: unknown[]) => useRoomSpeechRecorder(p as never), [])
    await hook.rerender([participant("p1", "Alice", makeStream().stream)])
    expect(FakeRecorder.instances).toHaveLength(0)
  })

  it("ends the previous speech's clips when a new speech starts, and on unmount", async () => {
    const a = makeStream()
    const hook = await renderHook(() => useRoomSpeechRecorder([participant("p1", "Alice", a.stream)]))
    await dispatch("debate-recording-started", { speechName: "1AC", video: true })
    await dispatch("debate-recording-started", { speechName: "1NC", video: true })
    expect(FakeRecorder.instances).toHaveLength(2)
    expect(FakeRecorder.instances[0].state).toBe("inactive")
    expect(FakeRecorder.instances[1].state).toBe("recording")
    hook.unmount()
    expect(FakeRecorder.instances[1].state).toBe("inactive")
  })

  it("tolerates a MediaRecorder that cannot start", async () => {
    vi.stubGlobal(
      "MediaRecorder",
      class {
        constructor() {
          throw new Error("unsupported codec")
        }
      },
    )
    await renderHook(() => useRoomSpeechRecorder([participant("p1", "Alice", makeStream().stream)]))
    await dispatch("debate-recording-started", { speechName: "1AC", video: true })
    await dispatch("debate-recording-stopped", { speechName: "1AC" })
    expect(timer.saveClip).not.toHaveBeenCalled()
  })

  it("does nothing when MediaRecorder does not exist", async () => {
    vi.stubGlobal("MediaRecorder", undefined)
    await renderHook(() => useRoomSpeechRecorder([participant("p1", "Alice", makeStream().stream)]))
    await dispatch("debate-recording-started", { speechName: "1AC", video: true })
    expect(timer.saveClip).not.toHaveBeenCalled()
  })
})
