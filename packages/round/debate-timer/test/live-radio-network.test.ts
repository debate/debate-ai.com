/**
 * @fileoverview The live radio's network calls (register, tune in, list,
 * upload) with a stubbed `fetch`, and the segmented recorder run on its real
 * default clock — the parts the protocol suite injects around.
 */

import { afterEach, describe, expect, it, vi } from "vite-plus/test"

import {
  SegmentedRecorder,
  fetchLiveRound,
  fetchLiveRounds,
  liveRoundPagePath,
  registerLiveRound,
  sendLiveRegistration,
  uploadLiveSegment,
  type LiveRoundRegistration,
  type SegmentRecorderLike,
} from "../src/recorder/live-radio"

const json = (body: unknown, ok = true, status = 200) =>
  ({ ok, status, json: async () => body }) as unknown as Response
const badJson = (ok = true, status = 200) =>
  ({
    ok,
    status,
    json: async () => {
      throw new SyntaxError("bad json")
    },
  }) as unknown as Response

const registration: LiveRoundRegistration = {
  slug: "toc/octos",
  title: "Octos",
  tournamentName: "TOC",
  roundLevel: "Octos",
  aff: "A",
  neg: "B",
  debaters: ["a@example.com"],
  invitees: [],
  isPrivate: false,
  enabled: true,
}

afterEach(() => {
  vi.useRealTimers()
})

describe("liveRoundPagePath", () => {
  it("links the library page for a stream, encoding the id", () => {
    expect(liveRoundPagePath("toc-octos")).toBe("/videos/live/toc-octos")
    expect(liveRoundPagePath("a b")).toBe("/videos/live/a%20b")
  })
})

describe("registerLiveRound", () => {
  it("PUTs the registration as JSON and returns the stream id", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(json({ id: "toc-octos" }))
    expect(await registerLiveRound(registration, "/api/x", fetchImpl)).toBe("toc-octos")
    expect(fetchImpl).toHaveBeenCalledWith("/api/x", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(registration),
    })
  })

  it("returns null for a refusal, an invalid id, an unreadable body or a network error", async () => {
    expect(await registerLiveRound(registration, "/api/x", vi.fn().mockResolvedValue(json({}, false, 403)))).toBeNull()
    expect(await registerLiveRound(registration, "/api/x", vi.fn().mockResolvedValue(json({ id: "../bad" })))).toBeNull()
    expect(await registerLiveRound(registration, "/api/x", vi.fn().mockResolvedValue(badJson()))).toBeNull()
    expect(await registerLiveRound(registration, "/api/x", vi.fn().mockRejectedValue(new Error("offline")))).toBeNull()
  })
})

describe("sendLiveRegistration", () => {
  it("says why a change wasn't confirmed", async () => {
    const send = (fetchImpl: typeof fetch) => sendLiveRegistration(registration, "/api/x", fetchImpl)
    expect(await send(vi.fn().mockResolvedValue(json({ id: "toc-octos" })))).toEqual({ ok: true, id: "toc-octos" })
    expect(await send(vi.fn().mockResolvedValue(json({}, false, 401)))).toEqual({ ok: false, reason: "signed-out" })
    expect(await send(vi.fn().mockResolvedValue(json({}, false, 403)))).toEqual({ ok: false, reason: "not-allowed" })
    expect(await send(vi.fn().mockResolvedValue(json({}, false, 503)))).toEqual({ ok: false, reason: "failed" })
    expect(await send(vi.fn().mockResolvedValue(badJson()))).toEqual({ ok: false, reason: "failed" })
    expect(await send(vi.fn().mockRejectedValue(new Error("offline")))).toEqual({ ok: false, reason: "failed" })
  })
})

describe("fetchLiveRound", () => {
  it("reads a stream's segments after a sequence number", async () => {
    const detail = { stream: { id: "toc-octos" }, segments: [] }
    const fetchImpl = vi.fn().mockResolvedValue(json(detail))
    expect(await fetchLiveRound("toc octos", 4, "/api/x", fetchImpl)).toBe(detail)
    expect(fetchImpl).toHaveBeenCalledWith("/api/x?id=toc%20octos&after=4", { cache: "no-store" })
  })

  it("starts from the beginning by default", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(json({ stream: {}, segments: [] }))
    await fetchLiveRound("a", undefined, "/api/x", fetchImpl)
    expect(fetchImpl.mock.calls[0][0]).toBe("/api/x?id=a&after=-1")
  })

  it("returns null when the stream can't be read", async () => {
    expect(await fetchLiveRound("a", -1, "/api/x", vi.fn().mockResolvedValue(json({}, false, 404)))).toBeNull()
    expect(await fetchLiveRound("a", -1, "/api/x", vi.fn().mockRejectedValue(new Error("offline")))).toBeNull()
  })
})

describe("fetchLiveRounds", () => {
  it("lists the streams", async () => {
    const streams = [{ id: "a" }, { id: "b" }]
    expect(await fetchLiveRounds("/api/x", vi.fn().mockResolvedValue(json({ streams })))).toBe(streams)
  })

  it("lists none for an error response, a malformed payload or a network error", async () => {
    expect(await fetchLiveRounds("/api/x", vi.fn().mockResolvedValue(json({}, false, 500)))).toEqual([])
    expect(await fetchLiveRounds("/api/x", vi.fn().mockResolvedValue(json({ streams: "nope" })))).toEqual([])
    expect(await fetchLiveRounds("/api/x", vi.fn().mockRejectedValue(new Error("offline")))).toEqual([])
  })
})

describe("uploadLiveSegment errors", () => {
  const segment = { blob: new Blob(["x"], { type: "audio/webm;codecs=opus" }), durationMs: 1234.6, speech: "1AC" }

  it("posts the container type without codecs and a rounded duration, returning the sequence number", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(json({ seq: 3 }))
    expect(await uploadLiveSegment("toc", segment, "/api/x", fetchImpl)).toBe(3)
    expect(fetchImpl).toHaveBeenCalledWith("/api/x?id=toc&speech=1AC&durationMs=1235", {
      method: "POST",
      headers: { "Content-Type": "audio/webm" },
      body: segment.blob,
      signal: expect.any(AbortSignal),
    })
  })

  it("defaults the content type for a typeless blob", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(json({ seq: 0 }))
    await uploadLiveSegment("toc", { ...segment, blob: new Blob(["x"]) }, "/api/x", fetchImpl)
    expect(fetchImpl.mock.calls[0][1].headers).toEqual({ "Content-Type": "audio/webm" })
  })

  it("throws the server's message, or a status message when the body gives none", async () => {
    await expect(
      uploadLiveSegment("toc", segment, "/api/x", vi.fn().mockResolvedValue(json({ error: "Not your stream" }, false, 403))),
    ).rejects.toThrow("Not your stream")
    await expect(uploadLiveSegment("toc", segment, "/api/x", vi.fn().mockResolvedValue(badJson(false, 502)))).rejects.toThrow(
      "Segment upload failed (502).",
    )
    await expect(uploadLiveSegment("toc", segment, "/api/x", vi.fn().mockResolvedValue(json({ seq: "1" })))).rejects.toThrow(
      "Segment upload failed (200).",
    )
  })
})

describe("SegmentedRecorder on the real clock", () => {
  function fakeRecorder(mimeType = ""): SegmentRecorderLike & { emit: (blob: Blob) => void } {
    const recorder = {
      state: "inactive",
      mimeType,
      ondataavailable: null as null | ((e: { data: Blob }) => void),
      onstop: null as null | (() => void),
      start() {
        recorder.state = "recording"
      },
      stop() {
        recorder.state = "inactive"
        recorder.onstop?.()
      },
      emit(blob: Blob) {
        recorder.ondataavailable?.({ data: blob })
      },
    }
    return recorder as unknown as SegmentRecorderLike & { emit: (blob: Blob) => void }
  }

  it("rolls to a new segment on the default timer and emits the finished one", () => {
    vi.useFakeTimers()
    const recorders: ReturnType<typeof fakeRecorder>[] = []
    const onSegment = vi.fn()
    const rec = new SegmentedRecorder({
      createRecorder: () => {
        const r = fakeRecorder()
        recorders.push(r)
        return r
      },
      onSegment,
      segmentMs: 1000,
    })
    expect(rec.isRunning).toBe(false)
    rec.start()
    rec.start()
    expect(rec.isRunning).toBe(true)
    expect(recorders).toHaveLength(1)

    recorders[0].emit(new Blob(["a"], { type: "audio/ogg" }))
    recorders[0].emit(new Blob([]))
    vi.advanceTimersByTime(1000)
    expect(recorders).toHaveLength(2)
    expect(onSegment).toHaveBeenCalledTimes(1)
    const { blob, durationMs } = onSegment.mock.calls[0][0]
    expect(blob.type).toBe("audio/ogg")
    expect(durationMs).toBeGreaterThanOrEqual(1000)

    rec.stop()
    rec.stop()
    expect(rec.isRunning).toBe(false)
    expect(recorders[1].state).toBe("inactive")
    vi.advanceTimersByTime(5000)
    expect(recorders).toHaveLength(2)
  })

  it("emits nothing for a segment that captured no data, and prefers the recorder's own mime type", () => {
    vi.useFakeTimers()
    const recorders: ReturnType<typeof fakeRecorder>[] = []
    const onSegment = vi.fn()
    const rec = new SegmentedRecorder({
      createRecorder: () => {
        const r = fakeRecorder(recorders.length === 0 ? "" : "audio/mp4")
        recorders.push(r)
        return r
      },
      onSegment,
      segmentMs: 500,
    })
    rec.start()
    vi.advanceTimersByTime(500)
    expect(onSegment).not.toHaveBeenCalled()

    recorders[1].emit(new Blob(["b"], { type: "audio/ogg" }))
    rec.stop()
    expect(onSegment.mock.calls[0][0].blob.type).toBe("audio/mp4")
  })

  it("stopping before any recorder runs, and an untyped chunk, fall back to webm", () => {
    vi.useFakeTimers()
    const onSegment = vi.fn()
    const r = fakeRecorder()
    const rec = new SegmentedRecorder({ createRecorder: () => r, onSegment })
    rec.start()
    r.emit(new Blob(["x"]))
    rec.stop()
    expect(onSegment.mock.calls[0][0].blob.type).toBe("audio/webm")
  })
})
