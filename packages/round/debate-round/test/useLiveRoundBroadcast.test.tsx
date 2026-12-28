// @vitest-environment jsdom
/**
 * @fileoverview `useLiveRoundBroadcast`: a debater's browser goes on air for
 * their own speeches only — server-live detection for invitees, registration
 * for the host, speech start/stop events, mic failures and cleanup. The live
 * radio network calls and `MediaRecorder` are fakes; seat inference and the
 * who-broadcasts rule are real.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"

const radio = vi.hoisted(() => ({
  fetchLiveRound: vi.fn(),
  registerLiveRound: vi.fn(),
  uploadLiveSegment: vi.fn(),
}))
vi.mock("@debate-ai/timer/src/recorder/live-radio", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@debate-ai/timer/src/recorder/live-radio")>()),
  ...radio,
}))

import { LiveUploadError } from "@debate-ai/timer/src/recorder/live-radio"
import { useLiveRoundBroadcast } from "../src/round/useLiveRoundBroadcast"
import { RECORDING_STOPPED_EVENT } from "@debate-ai/timer/src/hooks/useSpeechRecorder"
import { cleanup, renderHook, run } from "./dom-helpers"

const speeches = [
  { name: "1AC", time: 8, speaker: "1A" },
  { name: "1NC", time: 8, speaker: "1N", secondary: true },
] as never

const baseRound = (over: Record<string, unknown> = {}) =>
  ({
    id: 1,
    slug: "2025/glen-final",
    tournamentName: "Glen",
    roundLevel: "Finals",
    liveStream: true,
    debaters: { aff: ["ann@x.com", "ab@x.com"], neg: ["bob@x.com", "bb@x.com"] },
    ...over,
  }) as any

type Opts = Parameters<typeof useLiveRoundBroadcast>[0]
const opts = (over: Partial<Opts> = {}): Opts => ({
  round: baseRound(),
  viewerEmails: ["ann@x.com"],
  speeches,
  ...over,
})
const hook = (o: Opts) => renderHook((p: Opts) => useLiveRoundBroadcast(p), o)

const tracks = { stop: vi.fn() }
const stream = { getTracks: () => [tracks, tracks] }
const getUserMedia = vi.fn()
const recorders: any[] = []

class FakeRecorder {
  state = "inactive"
  mimeType = "audio/webm"
  ondataavailable: any = null
  onstop: any = null
  options: any
  constructor(_stream: unknown, options: unknown) {
    this.options = options
    recorders.push(this)
  }
  start() {
    this.state = "recording"
  }
  stop() {
    this.state = "inactive"
    this.ondataavailable?.({ data: new Blob(["abc"], { type: "audio/webm" }) })
    this.onstop?.()
  }
  static isTypeSupported = (t: string) => t === "audio/webm;codecs=opus"
}

const announce = (speechName?: string) =>
  run(async () => {
    window.dispatchEvent(new CustomEvent("debate-recording-started", { detail: speechName === undefined ? {} : { speechName } }))
    await vi.advanceTimersByTimeAsync(0)
  })

beforeEach(() => {
  vi.useFakeTimers()
  recorders.length = 0
  tracks.stop.mockClear()
  radio.fetchLiveRound.mockReset().mockResolvedValue({ stream: { status: "live" } })
  radio.registerLiveRound.mockReset().mockResolvedValue("2025-glen-final")
  radio.uploadLiveSegment.mockReset().mockResolvedValue(1)
  getUserMedia.mockReset().mockResolvedValue(stream)
  vi.stubGlobal("MediaRecorder", FakeRecorder)
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia } })
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe("useLiveRoundBroadcast", () => {
  it("is off without a slug and never listens for recordings", async () => {
    const h = await hook(opts({ round: baseRound({ slug: "", liveStream: false }) }))
    expect(h.result.current).toEqual({ streamId: null, enabled: false, onAirSpeech: null, upload: { retrying: false, lostMs: 0 } })
    await announce("1AC")
    expect(getUserMedia).not.toHaveBeenCalled()
    expect(radio.registerLiveRound).not.toHaveBeenCalled()
  })

  it("registers a locally switched-on round and reports it enabled", async () => {
    const h = await hook(opts())
    await run(() => vi.advanceTimersByTimeAsync(0))
    expect(radio.registerLiveRound).toHaveBeenCalledWith(expect.objectContaining({ slug: "2025/glen-final", enabled: true }))
    expect(h.result.current).toMatchObject({ streamId: "2025-glen-final", enabled: true })
  })

  it("learns from the server whether an invitee's round is live", async () => {
    const live = await hook(opts({ round: baseRound({ liveStream: false }), viewerEmails: ["judge@x.com"] }))
    await run(() => vi.advanceTimersByTimeAsync(0))
    expect(radio.fetchLiveRound).toHaveBeenCalledWith("2025-glen-final", Number.MAX_SAFE_INTEGER)
    expect(live.result.current.enabled).toBe(true)
    cleanup()
    radio.fetchLiveRound.mockResolvedValue({ stream: { status: "ended" } })
    const ended = await hook(opts({ round: baseRound({ liveStream: false }) }))
    await run(() => vi.advanceTimersByTimeAsync(0))
    expect(ended.result.current.enabled).toBe(false)
  })

  it("keeps the round off when registration fails", async () => {
    radio.registerLiveRound.mockResolvedValue(null)
    const h = await hook(opts({ round: baseRound() }))
    await run(() => vi.advanceTimersByTimeAsync(0))
    expect(h.result.current.enabled).toBe(true)
    expect(h.result.current.onAirSpeech).toBeNull()
  })

  it("goes on air for the viewer's own speech, uploads segments tagged with it, and stops with the recorder", async () => {
    const h = await hook(opts())
    await announce("1AC")
    expect(getUserMedia).toHaveBeenCalledWith({ audio: { echoCancellation: true, noiseSuppression: true } })
    expect(h.result.current.onAirSpeech).toBe("1AC")
    expect(recorders).toHaveLength(1)
    expect(recorders[0].options.mimeType).toBe("audio/webm;codecs=opus")

    await run(() => {
      window.dispatchEvent(new Event(RECORDING_STOPPED_EVENT))
    })
    expect(h.result.current.onAirSpeech).toBeNull()
    await run(() => vi.advanceTimersByTimeAsync(10))
    expect(radio.uploadLiveSegment).toHaveBeenCalledWith(
      "2025-glen-final",
      expect.objectContaining({ speech: "1AC" }),
    )
    expect(tracks.stop).not.toHaveBeenCalled()
    await run(() => vi.advanceTimersByTimeAsync(600))
    expect(tracks.stop).toHaveBeenCalledTimes(2)
  })

  it("rolls to a new segment recorder every few seconds while on air", async () => {
    await hook(opts())
    await announce("1AC")
    await run(() => vi.advanceTimersByTimeAsync(5000))
    expect(recorders.length).toBeGreaterThanOrEqual(2)
  })

  it("does not broadcast another debater's speech or for a judge", async () => {
    const other = await hook(opts())
    await announce("1NC")
    expect(other.result.current.onAirSpeech).toBeNull()
    expect(getUserMedia).not.toHaveBeenCalled()
    cleanup()
    const judge = await hook(opts({ round: baseRound({ judges: ["j@x.com"] }), viewerEmails: ["j@x.com"] }))
    await announce("1AC")
    expect(judge.result.current.onAirSpeech).toBeNull()
  })

  it("lets the timer device broadcast when no debater on the invite is an email", async () => {
    const h = await hook(opts({ round: baseRound({ debaters: { aff: ["Ann"], neg: ["Bob"] } }), viewerEmails: [] }))
    await announce("1NC")
    expect(h.result.current.onAirSpeech).toBe("1NC")
  })

  it("does nothing for an event without a speech name or when the stream is not live", async () => {
    const h = await hook(opts())
    await announce()
    expect(getUserMedia).not.toHaveBeenCalled()
    cleanup()
    radio.fetchLiveRound.mockResolvedValue(null)
    const off = await hook(opts({ round: baseRound({ liveStream: false }) }))
    await announce("1AC")
    expect(off.result.current.onAirSpeech).toBeNull()
    expect(getUserMedia).not.toHaveBeenCalled()
    expect(h.result.current.onAirSpeech).toBeNull()
  })

  it("skips quietly when there is no round, no MediaRecorder, or no microphone API", async () => {
    await hook(opts({ round: null }))
    await announce("1AC")
    expect(getUserMedia).not.toHaveBeenCalled()
    cleanup()
    vi.stubGlobal("MediaRecorder", undefined)
    await hook(opts())
    await announce("1AC")
    expect(getUserMedia).not.toHaveBeenCalled()
    cleanup()
    vi.stubGlobal("MediaRecorder", FakeRecorder)
    Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: undefined })
    const h = await hook(opts())
    await announce("1AC")
    expect(h.result.current.onAirSpeech).toBeNull()
  })

  it("stays off air when microphone permission is denied", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
    getUserMedia.mockRejectedValue(new Error("denied"))
    const h = await hook(opts())
    await announce("1AC")
    expect(h.result.current.onAirSpeech).toBeNull()
    expect(warn).toHaveBeenCalledWith("Live stream: microphone unavailable", expect.any(Error))
    expect(recorders).toHaveLength(0)
  })

  it("releases the mic if the speech was stopped while it was being opened", async () => {
    let grant!: (s: unknown) => void
    getUserMedia.mockReturnValue(new Promise((r) => (grant = r)))
    const h = await hook(opts())
    await announce("1AC")
    await run(() => {
      window.dispatchEvent(new Event(RECORDING_STOPPED_EVENT))
    })
    await run(() => grant(stream))
    expect(tracks.stop).toHaveBeenCalledTimes(2)
    expect(recorders).toHaveLength(0)
    expect(h.result.current.onAirSpeech).toBeNull()
  })

  it("stops listening and ends the broadcast on unmount", async () => {
    const h = await hook(opts())
    await announce("1AC")
    h.unmount()
    await run(() => vi.advanceTimersByTimeAsync(600))
    expect(tracks.stop).toHaveBeenCalledTimes(2)
    getUserMedia.mockClear()
    await announce("1AC")
    expect(getUserMedia).not.toHaveBeenCalled()
  })

  it("starting a second speech replaces the first", async () => {
    const h = await hook(opts({ round: baseRound({ debaters: { aff: ["Ann"], neg: ["Bob"] } }), viewerEmails: [] }))
    await announce("1AC")
    await announce("1NC")
    expect(h.result.current.onAirSpeech).toBe("1NC")
    expect(recorders[0].state).toBe("inactive")
  })

  /** Records one segment of the 1AC and ends the speech. */
  const speak = async () => {
    await announce("1AC")
    await run(async () => {
      window.dispatchEvent(new Event(RECORDING_STOPPED_EVENT))
      await vi.advanceTimersByTimeAsync(0)
    })
  }

  it("reports audio that isn't getting through, and clears it once it does", async () => {
    radio.uploadLiveSegment.mockRejectedValueOnce(new LiveUploadError("busy", 503, 5000))
    const h = await hook(opts())
    await speak()
    expect(h.result.current.upload).toEqual({ retrying: true, lostMs: 0 })
    await run(() => vi.advanceTimersByTimeAsync(4900))
    expect(radio.uploadLiveSegment).toHaveBeenCalledTimes(1)
    await run(() => vi.advanceTimersByTimeAsync(200))
    expect(radio.uploadLiveSegment).toHaveBeenCalledTimes(2)
    expect(radio.uploadLiveSegment.mock.calls[1][1].id).toBe(radio.uploadLiveSegment.mock.calls[0][1].id)
    expect(h.result.current.upload).toEqual({ retrying: false, lostMs: 0 })
  })

  it("holds the audio and registers again when switching the stream on had failed", async () => {
    radio.registerLiveRound.mockResolvedValueOnce(null).mockResolvedValueOnce(null)
    radio.uploadLiveSegment.mockRejectedValueOnce(new LiveUploadError("Not found", 404))
    const h = await hook(opts())
    await speak()
    expect(h.result.current.upload.retrying).toBe(true)
    await run(() => vi.advanceTimersByTimeAsync(1100))
    expect(radio.registerLiveRound).toHaveBeenCalledTimes(3)
    expect(radio.uploadLiveSegment).toHaveBeenCalledTimes(2)
    expect(h.result.current.upload).toEqual({ retrying: false, lostMs: 0 })
  })

  it("doesn't resend to a stream that is gone, and never registers for an invitee", async () => {
    radio.uploadLiveSegment.mockRejectedValue(new LiveUploadError("Not found", 404))
    await hook(opts({ round: baseRound({ liveStream: false }) }))
    await speak()
    await run(() => vi.advanceTimersByTimeAsync(20_000))
    expect(radio.uploadLiveSegment).toHaveBeenCalledTimes(1)
    expect(radio.registerLiveRound).not.toHaveBeenCalled()
  })

  it("keeps sending after the round is left, without registering another round", async () => {
    radio.uploadLiveSegment.mockRejectedValueOnce(new LiveUploadError("busy", 503))
    const h = await hook(opts())
    await speak()
    radio.registerLiveRound.mockClear()
    h.unmount()
    await run(() => vi.advanceTimersByTimeAsync(1100))
    expect(radio.uploadLiveSegment).toHaveBeenCalledTimes(2)
    expect(radio.registerLiveRound).not.toHaveBeenCalled()
  })
})
