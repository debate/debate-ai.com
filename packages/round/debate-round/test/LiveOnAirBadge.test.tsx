/**
 * @fileoverview The live-stream pill tells a debater whether their audio is
 * reaching the stream: on air, reconnecting, or missing some of it.
 */

import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vite-plus/test"

import { LiveOnAirBadge } from "../src/round/LiveOnAirBadge"
import type { LiveRoundBroadcastState } from "../src/round/useLiveRoundBroadcast"

const html = (over: Partial<LiveRoundBroadcastState> = {}) =>
  renderToStaticMarkup(
    <LiveOnAirBadge
      state={{ streamId: "toc-octos", enabled: true, onAirSpeech: null, upload: { retrying: false, lostMs: 0 }, ...over }}
    />,
  )

describe("LiveOnAirBadge", () => {
  it("shows nothing for a round that isn't live", () => {
    expect(html({ enabled: false })).toBe("")
    expect(html({ streamId: null })).toBe("")
  })

  it("links to the listening page, on air or between speeches", () => {
    expect(html()).toContain("Live stream")
    expect(html()).toContain('href="/videos/live/toc-octos"')
    expect(html({ onAirSpeech: "1AC" })).toContain("On air · 1AC")
  })

  it("says reconnecting, not on air, while audio isn't getting through", () => {
    const during = html({ onAirSpeech: "1AC", upload: { retrying: true, lostMs: 0 } })
    expect(during).toContain("Reconnecting · 1AC")
    expect(during).not.toContain("On air")
    expect(html({ upload: { retrying: true, lostMs: 0 } })).toContain("Sending audio…")
  })

  it("says how much audio never reached the stream", () => {
    expect(html({ upload: { retrying: false, lostMs: 65_000 } })).toContain("1:05 not sent")
    expect(html({ onAirSpeech: "1AC", upload: { retrying: false, lostMs: 300 } })).toContain("0:01 not sent")
  })
})
