import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import {
  DOWNLOAD_CLICKED_EVENT,
  DOWNLOAD_TARGETS,
  emptyDownloadCounts,
  fetchDownloadCounts,
  isDownloadTarget,
  normalizeDownloadCounts,
  recordDownloadClick,
} from "../../../../src/lib/analytics/amplitude/download-clicks"
import { setAmplitudeTrackClient } from "../../../../src/lib/analytics/amplitude/track"

describe("download click helpers", () => {
  afterEach(() => {
    setAmplitudeTrackClient(null)
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it("knows the six homepage download targets", () => {
    expect(DOWNLOAD_TARGETS).toEqual([
      "chrome-extension",
      "windows",
      "macos",
      "linux",
      "ios",
      "android",
    ])
    expect(isDownloadTarget("windows")).toBe(true)
    expect(isDownloadTarget("file-market")).toBe(false)
  })

  it("fills missing counts with zeros", () => {
    expect(normalizeDownloadCounts({ windows: 3, android: 1.9 })).toEqual({
      ...emptyDownloadCounts(),
      windows: 3,
      android: 1,
    })
  })

  it("loads counters from GET /api/downloads/click", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ counts: { windows: 4, linux: 2 } }),
    })
    vi.stubGlobal("fetch", fetchMock)

    await expect(fetchDownloadCounts()).resolves.toEqual({
      ...emptyDownloadCounts(),
      windows: 4,
      linux: 2,
    })
    expect(fetchMock).toHaveBeenCalledWith("/api/downloads/click", expect.objectContaining({
      credentials: "same-origin",
    }))
  })

  it("returns zeros when the counters request fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")))
    await expect(fetchDownloadCounts()).resolves.toEqual(emptyDownloadCounts())
  })

  it("tracks Amplitude only when the Worker inserts a unique-IP row", async () => {
    const track = vi.fn()
    setAmplitudeTrackClient({ track })
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          ok: true,
          inserted: true,
          counts: { windows: 1 },
          total: 1,
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          ok: true,
          inserted: false,
          counts: { windows: 1 },
          total: 1,
        }),
      })
    vi.stubGlobal("fetch", fetchMock)

    const first = await recordDownloadClick("windows")
    expect(first.inserted).toBe(true)
    expect(track).toHaveBeenCalledTimes(1)
    expect(track).toHaveBeenCalledWith(DOWNLOAD_CLICKED_EVENT, {
      download_target: "windows",
      is_unique_ip: true,
    })

    const second = await recordDownloadClick("windows")
    expect(second.inserted).toBe(false)
    expect(track).toHaveBeenCalledTimes(1)
  })
})

describe("recordDownloadClick request shape", () => {
  beforeEach(() => {
    setAmplitudeTrackClient(null)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it("POSTs the target with keepalive so navigation does not drop the beacon", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ ok: true, inserted: false, counts: {}, total: 0 }),
    })
    vi.stubGlobal("fetch", fetchMock)

    await recordDownloadClick("chrome-extension")
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/downloads/click",
      expect.objectContaining({
        method: "POST",
        keepalive: true,
        body: JSON.stringify({ target: "chrome-extension" }),
      }),
    )
  })
})
