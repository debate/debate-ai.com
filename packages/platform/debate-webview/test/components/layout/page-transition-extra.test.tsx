/** @vitest-environment jsdom */
import { act } from "react"
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test"

import { cleanup, installDomShims, mount } from "../../helpers/dom"

const nav = vi.hoisted(() => ({ pathname: "/videos" }))
vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname }))

import { PageTransition } from "../../../src/components/layout/PageTransition"

const cancel = vi.fn()
const animate = vi.fn((_keyframes: unknown, _options: unknown) => ({ cancel }))
const originalMatchMedia = window.matchMedia
let reduced = false

beforeAll(installDomShims)
beforeEach(() => {
  vi.useFakeTimers()
  nav.pathname = "/videos"
  window.history.replaceState(null, "", "/videos")
  animate.mockClear()
  cancel.mockClear()
  reduced = false
  ;(Element.prototype as unknown as { animate: typeof animate }).animate = animate
  window.matchMedia = ((query: string) => ({ matches: reduced, media: query })) as unknown as typeof window.matchMedia
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  delete (Element.prototype as { animate?: unknown }).animate
  window.matchMedia = originalMatchMedia
})

function clickLink(container: HTMLElement) {
  act(() => {
    container.querySelector("a")!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }))
  })
}

const Page = ({ href = "/practice" }: { href?: string }) => (
  <PageTransition>
    <a href={href} onClick={(e) => e.preventDefault()}>
      go
    </a>
  </PageTransition>
)

const loader = () => document.querySelector('[data-testid="page-transition-loader"]')

describe("PageTransition animation and cleanup", () => {
  it("dims the page while a navigation is pending, then restores it and fades the new page in", () => {
    const view = mount(<Page />)
    clickLink(view.container)
    expect(animate).toHaveBeenCalledWith([{ opacity: 1 }, { opacity: 0.6 }], expect.objectContaining({ delay: 100, fill: "forwards" }))
    animate.mockClear()
    nav.pathname = "/practice"
    view.rerender(<Page />)
    expect(cancel).toHaveBeenCalledTimes(1)
    expect(animate).toHaveBeenCalledWith([{ opacity: 0 }, { opacity: 1 }], expect.objectContaining({ duration: 160 }))
  })

  it("does not animate when the reader prefers reduced motion", () => {
    reduced = true
    const view = mount(<Page />)
    clickLink(view.container)
    nav.pathname = "/practice"
    view.rerender(<Page />)
    expect(animate).not.toHaveBeenCalled()
  })

  it("treats a browser without matchMedia as not reduced", () => {
    ;(window as { matchMedia?: unknown }).matchMedia = undefined
    const view = mount(<Page />)
    clickLink(view.container)
    expect(animate).toHaveBeenCalled()
  })

  it("gives up waiting after a very long navigation and hides the loader", () => {
    const view = mount(<Page />)
    clickLink(view.container)
    act(() => vi.advanceTimersByTime(1100))
    expect(loader()).not.toBeNull()
    act(() => vi.advanceTimersByTime(15000))
    expect(loader()).toBeNull()
    expect(cancel).toHaveBeenCalled()
  })

  it("ends the wait when the address bar reaches a query-string-only target", () => {
    const view = mount(<Page href="/videos?tab=lectures" />)
    clickLink(view.container)
    act(() => vi.advanceTimersByTime(1100))
    expect(loader()).not.toBeNull()
    window.history.replaceState(null, "", "/videos?tab=lectures")
    act(() => vi.advanceTimersByTime(150))
    expect(loader()).toBeNull()
  })

  it("keeps waiting while the address bar has not reached the target", () => {
    const view = mount(<Page />)
    clickLink(view.container)
    act(() => vi.advanceTimersByTime(1100))
    act(() => vi.advanceTimersByTime(300))
    expect(loader()).not.toBeNull()
  })

  it("restarts cleanly when a second link is clicked mid-navigation", () => {
    const view = mount(<Page />)
    clickLink(view.container)
    act(() => vi.advanceTimersByTime(600))
    clickLink(view.container)
    act(() => vi.advanceTimersByTime(600))
    expect(loader()).toBeNull()
    act(() => vi.advanceTimersByTime(500))
    expect(loader()).not.toBeNull()
  })

  it("clears a pending navigation when it unmounts", () => {
    const view = mount(<Page />)
    clickLink(view.container)
    view.unmount()
    expect(cancel).toHaveBeenCalled()
  })
})
