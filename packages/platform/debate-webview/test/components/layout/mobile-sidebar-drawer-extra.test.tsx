/** @vitest-environment jsdom */
import { act } from "react"
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test"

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
vi.mock("../../../src/components/layout/app-sidebar/TeamworkSidebarNav", () => ({
  TeamworkSidebarNav: () => <div>teamwork-nav</div>,
}))
vi.mock("../../../src/components/layout/app-sidebar/PracticeSidebarNav", () => ({
  PracticeSidebarNav: () => <div>practice-nav</div>,
}))
vi.mock("../../../src/components/layout/app-sidebar/sidebar-account", () => ({
  SidebarAccount: () => <div>account-row</div>,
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
  it("shows the tool tree and the account row for a tools view", () => {
    mount(<MobileSidebarDrawer open onOpenChange={() => {}} />)
    const text = bodyText()
    expect(text).toContain("library-tree")
    expect(text).toContain("tool-footer")
    expect(text).toContain("account-row")
    expect(text).not.toContain("docs-panels")
  })

  it("shows only the document panels for the editor", () => {
    state.kind = "editor"
    mount(<MobileSidebarDrawer open onOpenChange={() => {}} />)
    const text = bodyText()
    expect(text).toContain("docs-panels")
    expect(text).not.toContain("library-tree")
    expect(text).toContain("account-row")
  })

  it("keeps the library tree under the document panels on Shared Cites", () => {
    state.kind = "cards"
    mount(<MobileSidebarDrawer open onOpenChange={() => {}} />)
    const text = bodyText()
    expect(text).toContain("docs-panels")
    expect(text).toContain("library-tree")
    expect(text).toContain("tool-footer")
    expect(text).toContain("account-row")
  })

  it("shows the Teamwork section list instead of the library tree", () => {
    state.kind = "teamwork"
    mount(<MobileSidebarDrawer open onOpenChange={() => {}} />)
    const text = bodyText()
    expect(text).toContain("teamwork-nav")
    expect(text).not.toContain("library-tree")
    expect(text).not.toContain("tool-footer")
    expect(text).toContain("account-row")
  })

  it("shows the Practice section list instead of the library tree", () => {
    state.kind = "practice"
    mount(<MobileSidebarDrawer open onOpenChange={() => {}} />)
    const text = bodyText()
    expect(text).toContain("practice-nav")
    expect(text).not.toContain("library-tree")
    expect(text).not.toContain("tool-footer")
    expect(text).toContain("account-row")
  })

  it("shows no tree for a view that owns its sidebar", () => {
    state.kind = "own"
    mount(<MobileSidebarDrawer open onOpenChange={() => {}} />)
    const text = bodyText()
    expect(text).not.toContain("library-tree")
    expect(text).not.toContain("docs-panels")
    expect(text).toContain("account-row")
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
