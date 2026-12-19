import { describe, expect, it } from "vite-plus/test"
import { resolveAmplitudeKey } from "../../../../src/lib/analytics/amplitude/key"

const KEY = "0123456789abcdef0123456789ABCDEF"

describe("resolveAmplitudeKey", () => {
  it("uses the build-time key", () => {
    expect(resolveAmplitudeKey(KEY)).toBe(KEY)
    expect(resolveAmplitudeKey(` ${KEY}\n`)).toBe(KEY)
  })

  it("starts nothing without a key, whatever the host", () => {
    expect(resolveAmplitudeKey(undefined)).toBeNull()
    expect(resolveAmplitudeKey("")).toBeNull()
  })

  it("rejects values that are not an Amplitude project API key", () => {
    expect(resolveAmplitudeKey("abc")).toBeNull()
    expect(resolveAmplitudeKey("your-amplitude-key")).toBeNull()
    expect(resolveAmplitudeKey(`${KEY}0`)).toBeNull()
  })
})
