/**
 * @fileoverview The guest watch beacon posts opens and watch-time deltas and
 * never throws on failure.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"

import { reportGuestVideoWatch } from "../../../src/lib/videos/guest-watch-beacon"

describe("reportGuestVideoWatch", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(new Response(JSON.stringify({ ok: true }), { status: 200 }))),
    )
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("POSTs the video id to the watch beacon", () => {
    reportGuestVideoWatch("dQw4w9WgXcQ")
    expect(fetch).toHaveBeenCalledWith(
      "/api/videos/watch-beacon",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ videoId: "dQw4w9WgXcQ" }),
      }),
    )
  })

  it("POSTs capped watchedSeconds with the video id", () => {
    reportGuestVideoWatch("dQw4w9WgXcQ", 120)
    expect(fetch).toHaveBeenCalledWith(
      "/api/videos/watch-beacon",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ videoId: "dQw4w9WgXcQ", watchedSeconds: 45 }),
      }),
    )
  })

  it("ignores an empty id and a rejected fetch", async () => {
    reportGuestVideoWatch("")
    expect(fetch).not.toHaveBeenCalled()
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.reject(new Error("offline"))),
    )
    expect(() => reportGuestVideoWatch("dQw4w9WgXcQ")).not.toThrow()
    await Promise.resolve()
  })
})
