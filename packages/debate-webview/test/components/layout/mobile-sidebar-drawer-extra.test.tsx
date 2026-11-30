/** @vitest-environment jsdom */
import { act } from "react"
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"

import { bodyText, cleanup, installDomShims, mount } from "../../helpers/dom"

const state = vi.hoisted(() => ({
  pathname: "/tools",
  kind: "tools" as string,
  sound: vi.fn(),
}))

vi.mock("next/navigation", () => ({ usePathname: () => state.pathname }))
vi.mock("../../../src/lib/mobile-sidebar", () => ({ mobileSidebarKind: () => state.kind }))
vi.mock("@debate-ai/timer", () => ({ playUISoundEffect: state.sound }))
vi.mock("@debate-ai/videos", () => ({
  LibrarySidebarTree: () => <div>library-tree</div>,
  ToolSidebarFooter: () => <div>tool-footer</div>,
}))
vi.mock("@debate-ai/reason-docs/docs/ReasonDocsSidebarPanels", () => ({
  ReasonDocsSidebarPanels: () => <div>docs-panels</div>,
}))
vi.mock("../../../src/components/layout/app-sidebar/sidebar-settings-button", () => ({
  SidebarSettingsButton: () => <div>settings-button</div>,
}))

import { MobileSidebarDrawer } from "../../../src/components/layout/MobileSidebarDrawer"

beforeAll(installDomShims)
beforeEach(() => {
  state.pathname = "/tools"
  state.kind = "tools"
  state.sound.mockClear()
})
afterEach(cleanup)

describe("MobileSidebarDrawer", () => {
  it("shows the tool tree and settings for a tools view", () => {
    mount(<MobileSidebarDrawer open onOpenChange={() => {}} />)
    const text = bodyText()
    expect(text).toContain("library-tree")
    expect(text).toContain("tool-footer")
    expect(text).toContain("settings-button")
    expect(text).not.toContain("docs-panels")
  })

  it("shows only the document panels for the editor", () => {
    state.kind = "editor"
    mount(<MobileSidebarDrawer open onOpenChange={() => {}} />)
    const text = bodyText()
    expect(text).toContain("docs-panels")
    expect(text).not.toContain("library-tree")
    expect(text).toContain("settings-button")
  })

  it("shows no tree for a view that owns its sidebar", () => {
    state.kind = "own"
    mount(<MobileSidebarDrawer open onOpenChange={() => {}} />)
    const text = bodyText()
    expect(text).not.toContain("library-tree")
    expect(text).not.toContain("docs-panels")
    expect(text).toContain("settings-button")
  })

  it("renders nothing while closed and stays silent on mount", () => {
    mount(<MobileSidebarDrawer open={false} onOpenChange={() => {}} />)
    expect(bodyText()).toBe("")
    expect(state.sound).not.toHaveBeenCalled()
  })

  it("plays a sound when it opens and again when it closes, but not on a no-op rerender", () => {
    const onOpenChange = vi.fn()
    const view = mount(<MobileSidebarDrawer open={false} onOpenChange={onOpenChange} />)
    view.rerender(<MobileSidebarDrawer open onOpenChange={onOpenChange} />)
    expect(state.sound).toHaveBeenLastCalledWith("popUpOn")
    view.rerender(<MobileSidebarDrawer open onOpenChange={onOpenChange} />)
    expect(state.sound).toHaveBeenCalledTimes(1)
    view.rerender(<MobileSidebarDrawer open={false} onOpenChange={onOpenChange} />)
    expect(state.sound).toHaveBeenLastCalledWith("popDown")
  })

  it("closes whenever the route changes", () => {
    const onOpenChange = vi.fn()
    const view = mount(<MobileSidebarDrawer open onOpenChange={onOpenChange} />)
    onOpenChange.mockClear()
    state.pathname = "/videos"
    view.rerender(<MobileSidebarDrawer open onOpenChange={onOpenChange} />)
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it("asks to close when the overlay is dismissed with Escape", () => {
    const onOpenChange = vi.fn()
    mount(<MobileSidebarDrawer open onOpenChange={onOpenChange} />)
    onOpenChange.mockClear()
    act(() => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))
    })
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })
})
