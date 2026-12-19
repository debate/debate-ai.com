/** @vitest-environment jsdom */
import { act, createElement } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import { DeferredChrome } from "../../../../src/components/layout/providers/DeferredChrome"

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  container = document.createElement("div")
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe("DeferredChrome", () => {
  it("mounts children after requestIdleCallback", async () => {
    let idleCb: (() => void) | undefined
    vi.stubGlobal("requestIdleCallback", (cb: () => void) => {
      idleCb = cb
      return 1
    })
    vi.stubGlobal("cancelIdleCallback", vi.fn())

    await act(async () => {
      root.render(createElement(DeferredChrome, null, createElement("span", { id: "chrome" }, "ready")))
    })
    expect(container.querySelector("#chrome")).toBeNull()

    await act(async () => {
      idleCb?.()
    })
    expect(container.querySelector("#chrome")?.textContent).toBe("ready")
  })

  it("falls back to setTimeout when idle callbacks are missing", async () => {
    vi.useFakeTimers()
    // Ensure the idle API is absent so the timeout path runs.
    vi.stubGlobal("requestIdleCallback", undefined)

    await act(async () => {
      root.render(createElement(DeferredChrome, null, createElement("span", { id: "chrome" }, "ready")))
    })
    expect(container.querySelector("#chrome")).toBeNull()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(300)
    })
    expect(container.querySelector("#chrome")?.textContent).toBe("ready")
  })
})
