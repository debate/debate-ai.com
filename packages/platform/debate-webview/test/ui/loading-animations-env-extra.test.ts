import { afterEach, describe, expect, it, vi } from "vite-plus/test"
import { prefersReducedMotion, readAccentHue, FALLBACK_ACCENT_HUE } from "../../src/ui/loaders/loading-animations"

afterEach(() => vi.unstubAllGlobals())

describe("loading animation environment checks", () => {
  it("falls back without a document", () => {
    expect(readAccentHue()).toBe(FALLBACK_ACCENT_HUE)
  })

  it("reports no reduced motion without a window or matchMedia", () => {
    expect(prefersReducedMotion()).toBe(false)
    vi.stubGlobal("window", {})
    expect(prefersReducedMotion()).toBe(false)
  })

  it("reads the media query when available", () => {
    vi.stubGlobal("window", { matchMedia: () => ({ matches: true }) })
    expect(prefersReducedMotion()).toBe(true)
  })

  it("reads the accent hue from the document", () => {
    vi.stubGlobal("document", { documentElement: {} })
    vi.stubGlobal("window", { getComputedStyle: () => ({ getPropertyValue: () => " 200 " }) })
    expect(readAccentHue()).toBe(200)
  })
})
