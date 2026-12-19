/**
 * @vitest-environment jsdom
 *
 * Wheel / touch over the MDX tools sidepane must not scroll the page.
 */
import { afterEach, describe, expect, it, vi } from "vite-plus/test"
import {
  containSidebarWheel,
  openDocsToolsSidebarPanel,
} from "../components/fumadocs/layout/docs-tools-sidebar-scroll"

function scrollablePanel(height = 100, content = 300): HTMLDivElement {
  const el = document.createElement("div")
  Object.defineProperty(el, "clientHeight", { configurable: true, get: () => height })
  Object.defineProperty(el, "scrollHeight", { configurable: true, get: () => content })
  el.scrollTop = 0
  document.body.append(el)
  return el
}

afterEach(() => {
  document.body.replaceChildren()
})

describe("containSidebarWheel", () => {
  it("scrolls the sidepane and prevents the page from taking the wheel", () => {
    const port = scrollablePanel()
    const dispose = containSidebarWheel(port)
    const event = new WheelEvent("wheel", { deltaY: 40, cancelable: true, bubbles: true })
    const prevent = vi.spyOn(event, "preventDefault")

    port.dispatchEvent(event)

    expect(port.scrollTop).toBe(40)
    expect(prevent).toHaveBeenCalled()
    dispose()
  })

  it("still prevents page scroll when the sidepane has no overflow", () => {
    const port = scrollablePanel(100, 100)
    const dispose = containSidebarWheel(port)
    const event = new WheelEvent("wheel", { deltaY: 20, cancelable: true, bubbles: true })
    const prevent = vi.spyOn(event, "preventDefault")

    port.dispatchEvent(event)

    expect(port.scrollTop).toBe(0)
    expect(prevent).toHaveBeenCalled()
    dispose()
  })

  it("prevents page scroll at the top and bottom edges", () => {
    const port = scrollablePanel()
    const dispose = containSidebarWheel(port)

    const up = new WheelEvent("wheel", { deltaY: -10, cancelable: true, bubbles: true })
    const preventUp = vi.spyOn(up, "preventDefault")
    port.dispatchEvent(up)
    expect(port.scrollTop).toBe(0)
    expect(preventUp).toHaveBeenCalled()

    port.scrollTop = 200
    const down = new WheelEvent("wheel", { deltaY: 50, cancelable: true, bubbles: true })
    const preventDown = vi.spyOn(down, "preventDefault")
    port.dispatchEvent(down)
    expect(port.scrollTop).toBe(200)
    expect(preventDown).toHaveBeenCalled()
    dispose()
  })

  it("routes host wheel events to the open panel scrollport", () => {
    const host = document.createElement("div")
    const panel = scrollablePanel()
    panel.setAttribute("data-docs-tools-sidebar-panel", "Marks")
    host.append(panel)
    document.body.append(host)

    const dispose = containSidebarWheel(host, () => openDocsToolsSidebarPanel(host))
    const event = new WheelEvent("wheel", { deltaY: 25, cancelable: true, bubbles: true })
    host.dispatchEvent(event)

    expect(panel.scrollTop).toBe(25)
    dispose()
  })

  it("blocks touchmove chaining past the top edge", () => {
    const port = scrollablePanel()
    port.scrollTop = 0
    const dispose = containSidebarWheel(port)

    port.dispatchEvent(
      new TouchEvent("touchstart", {
        bubbles: true,
        cancelable: true,
        touches: [{ clientY: 100 } as Touch],
      }),
    )
    const move = new TouchEvent("touchmove", {
      bubbles: true,
      cancelable: true,
      touches: [{ clientY: 130 } as Touch],
    })
    const prevent = vi.spyOn(move, "preventDefault")
    port.dispatchEvent(move)

    expect(prevent).toHaveBeenCalled()
    dispose()
  })
})

describe("openDocsToolsSidebarPanel", () => {
  it("returns only the visible open panel", () => {
    const host = document.createElement("div")
    const hidden = document.createElement("div")
    hidden.setAttribute("data-docs-tools-sidebar-panel", "Voice")
    hidden.hidden = true
    const open = document.createElement("div")
    open.setAttribute("data-docs-tools-sidebar-panel", "Marks")
    host.append(hidden, open)

    expect(openDocsToolsSidebarPanel(host)).toBe(open)
  })
})
