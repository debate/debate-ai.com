/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vite-plus/test"

import { useIsMobile } from "../../src/ui/hooks/use-mobile"
import { flush, renderHook } from "../helpers/render-hook"

afterEach(() => vi.restoreAllMocks())

function stubMedia(width: number) {
  const listeners: Array<() => void> = []
  const removeEventListener = vi.fn()
  Object.defineProperty(window, "innerWidth", { configurable: true, value: width })
  window.matchMedia = vi.fn().mockReturnValue({
    addEventListener: (_: string, fn: () => void) => listeners.push(fn),
    removeEventListener,
  }) as unknown as typeof window.matchMedia
  return { listeners, removeEventListener }
}

describe("useIsMobile", () => {
  it("is true below the breakpoint and tracks changes", async () => {
    const { listeners, removeEventListener } = stubMedia(500)
    const { result, unmount } = await renderHook(() => useIsMobile())
    expect(result.current).toBe(true)
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 1200 })
    await flush(() => listeners[0]!())
    expect(result.current).toBe(false)
    await unmount()
    expect(removeEventListener).toHaveBeenCalled()
  })

  it("is false at desktop widths", async () => {
    stubMedia(768)
    const { result } = await renderHook(() => useIsMobile())
    expect(result.current).toBe(false)
  })
})
