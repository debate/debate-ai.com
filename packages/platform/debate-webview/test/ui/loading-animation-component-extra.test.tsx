/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vite-plus/test"

import { LoadingAnimation } from "../../src/ui/loaders/LoadingAnimation"
import { cleanup, mount } from "../helpers/dom"

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  delete (SVGElement.prototype as { pauseAnimations?: unknown }).pauseAnimations
})

function reducedMotion(matches: boolean) {
  window.matchMedia = vi.fn().mockReturnValue({ matches }) as unknown as typeof window.matchMedia
}

describe("LoadingAnimation", () => {
  it("draws an inline svg at the large size by default", () => {
    reducedMotion(false)
    const view = mount(<LoadingAnimation />)
    const svg = view.container.querySelector("svg")
    expect(svg).not.toBeNull()
    expect(view.container.firstElementChild?.getAttribute("aria-hidden")).toBe("true")
  })

  it("accepts a size and class name", () => {
    reducedMotion(false)
    const view = mount(<LoadingAnimation size="sm" className="extra" />)
    expect(view.container.firstElementChild?.className).toContain("extra")
  })

  it("pauses the clip for reduced motion when the browser supports it", () => {
    reducedMotion(true)
    const pause = vi.fn()
    ;(SVGElement.prototype as unknown as { pauseAnimations: () => void }).pauseAnimations = pause
    mount(<LoadingAnimation size="md" />)
    expect(pause).toHaveBeenCalledTimes(1)
  })

  it("tolerates a browser without pauseAnimations", () => {
    reducedMotion(true)
    expect(() => mount(<LoadingAnimation />)).not.toThrow()
  })
})
