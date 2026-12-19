import { describe, expect, it } from "vite-plus/test"
import { SESSION_REPLAY_OPTIONS } from "../../../../src/lib/analytics/amplitude/replay-config"

describe("Session Replay options", () => {
  it("blocks the card editor, whose snapshot is over Amplitude's event size limit", () => {
    expect(SESSION_REPLAY_OPTIONS.privacyConfig.blockSelector).toContain(".dec-cardmirror-root")
  })

  it("keeps recording every session", () => {
    expect(SESSION_REPLAY_OPTIONS.sampleRate).toBe(1)
  })
})
