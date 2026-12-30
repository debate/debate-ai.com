/** @vitest-environment jsdom */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test"

const state = vi.hoisted(() => ({
  pathname: "/tools" as string | null,
  docsRoute: false,
  cardsWorkspace: false,
}))

vi.mock("next/navigation", () => ({
  usePathname: () => state.pathname,
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock("@debate-ai/videos", () => ({ LibrarySidebarTree: () => <div data-stub="tree" /> }))
vi.mock("@debate-ai/reason-docs/lib/reason-docs/sidebar-routes", () => ({
  showsReasonDocsPanels: () => state.docsRoute,
  isCardsWorkspacePath: () => state.cardsWorkspace,
}))
vi.mock("@debate-ai/reason-docs/docs/ReasonDocsSidebarPanels", () => ({
  ReasonDocsSidebarPanels: ({ fill }: { fill?: boolean }) => (
    <div data-stub="panels" data-fill={String(!!fill)} />
  ),
}))
vi.mock("../../../src/components/layout/app-sidebar/TeamworkSidebarNav", () => ({
  TeamworkSidebarNav: () => <div data-stub="teamwork-nav" />,
}))
vi.mock("../../../src/components/layout/app-sidebar/PracticeSidebarNav", () => ({
  PracticeSidebarNav: () => <div data-stub="practice-nav" />,
}))
vi.mock("../../../src/components/layout/CategoryDock", () => ({
  CategoryDock: ({ embedded }: { embedded?: boolean }) => (
    <div data-stub="dock" data-embedded={String(!!embedded)} />
  ),
}))

import { AppSidebar, DOCS_SIDEBAR_SLOT_ID } from "../../../src/components/layout/app-sidebar/app-sidebar"
import { button, cleanup, click, installDomShims, mount } from "../../helpers/dom"

const stub = (name: string) => document.querySelector(`[data-stub="${name}"]`)

beforeAll(installDomShims)
beforeEach(() => {
  state.pathname = "/tools"
  state.docsRoute = false
  state.cardsWorkspace = false
})
afterEach(cleanup)

describe("AppSidebar", () => {
  it("shows the embedded dock and the library tree on a normal route", () => {
    mount(<AppSidebar />)
    expect(stub("dock")?.getAttribute("data-embedded")).toBe("true")
    expect(stub("tree")).not.toBeNull()
    expect(stub("panels")).toBeNull()
    expect(document.getElementById(DOCS_SIDEBAR_SLOT_ID)).toBeNull()
    expect(document.body.textContent).not.toContain("Collapse to icons")
  })

  it("swaps the tree for the document panels on an editor route", () => {
    state.docsRoute = true
    mount(<AppSidebar />)
    expect(stub("panels")?.getAttribute("data-fill")).toBe("true")
    expect(stub("tree")).toBeNull()
  })

  it("keeps the library tree under the document panels on Shared Cites", () => {
    state.pathname = "/research/cards"
    state.docsRoute = true
    state.cardsWorkspace = true
    mount(<AppSidebar />)
    expect(stub("panels")?.getAttribute("data-fill")).toBe("false")
    expect(stub("tree")).not.toBeNull()
  })

  it("keeps the tree on an editor route when the panels are switched off", () => {
    state.docsRoute = true
    mount(<AppSidebar docsPanels={false} />)
    expect(stub("panels")).toBeNull()
    expect(stub("tree")).not.toBeNull()
  })

  it("swaps the library tree for the Teamwork section list when teamworkNav is set", () => {
    state.pathname = "/research"
    mount(<AppSidebar teamworkNav />)
    expect(stub("teamwork-nav")).not.toBeNull()
    expect(stub("tree")).toBeNull()
    // The icon rail is the app nav on this view; the dock would be a second
    // app bar sitting on top of the Team & Research list.
    expect(stub("dock")).toBeNull()
  })

  it("swaps the library tree for the Practice section list when practiceNav is set", () => {
    state.pathname = "/practice/debates"
    mount(<AppSidebar practiceNav />)
    expect(stub("practice-nav")).not.toBeNull()
    expect(stub("tree")).toBeNull()
    expect(stub("dock")).toBeNull()
  })

  it("keeps the embedded dock when the Teamwork hub expands the rail into the library tree", () => {
    state.pathname = "/research"
    mount(<AppSidebar />)
    expect(stub("dock")?.getAttribute("data-embedded")).toBe("true")
    expect(stub("tree")).not.toBeNull()
    expect(stub("teamwork-nav")).toBeNull()
  })

  it("offers a collapse button when a handler is given", () => {
    const onCollapseToRail = vi.fn()
    mount(<AppSidebar onCollapseToRail={onCollapseToRail} />)
    click(button("Collapse to icons"))
    expect(onCollapseToRail).toHaveBeenCalledTimes(1)
  })

  it("leaves a slot for the docs navigation on a docs path, and tolerates no pathname", () => {
    state.pathname = "/docs/intro"
    mount(<AppSidebar />)
    expect(document.getElementById(DOCS_SIDEBAR_SLOT_ID)).not.toBeNull()
    // The docs column is the docs tree alone: no app dock and no tool sections.
    expect(stub("dock")).toBeNull()
    expect(stub("tree")).toBeNull()
    cleanup()
    state.pathname = null
    mount(<AppSidebar />)
    expect(document.getElementById(DOCS_SIDEBAR_SLOT_ID)).toBeNull()
  })
})
