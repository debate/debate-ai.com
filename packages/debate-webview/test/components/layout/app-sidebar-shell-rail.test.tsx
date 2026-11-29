/** @vitest-environment jsdom */
/**
 * @fileoverview `AppSidebarShell` beside Debate Editor: the app's sidebar is
 * the icon rail and the editor's own column (the dock and document panels) is
 * the wide sidebar; every other route keeps the one wide column with no rail.
 * The rail's expand button swaps it for the full tree, and the choice is
 * dropped when the editor is left and re-entered.
 */

import { act, type ReactNode } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const nav = vi.hoisted(() => ({ pathname: "/reason-editor" }))
const sidebar = vi.hoisted(() => ({ props: {} as Record<string, unknown> }))

vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname }))

vi.mock("@debate-ai/videos", async () => {
  const rail = await import("../../../../debate-videos/src/ui/layout/sidebar-rail")
  const { isGenericToolSidebarRoute, ownsItsLayout } = await import(
    "../../../../debate-videos/src/components/navigation/sidebar-nav/sidebar-routes"
  )
  return {
    ...rail,
    isGenericToolSidebarRoute,
    ownsItsLayout,
    setSidebarCollapsed: vi.fn(),
    ResizableSidebarLayout: ({
      rail: railNode,
      sidebar: sidebarNode,
      children,
    }: {
      rail?: ReactNode
      sidebar: ReactNode
      children: ReactNode
    }) => (
      <div data-testid="layout" data-rail={railNode === undefined ? "undefined" : railNode === null ? "null" : "node"}>
        {railNode}
        <aside>{sidebarNode}</aside>
        <main>{children}</main>
      </div>
    ),
    SidebarIconRail: ({ onExpand }: { onExpand?: () => void }) => (
      <nav data-testid="rail">
        <button type="button" aria-label="Expand sidebar" onClick={onExpand} />
      </nav>
    ),
  }
})

vi.mock("../../../src/components/layout/app-sidebar/app-sidebar", () => ({
  AppSidebar: (props: Record<string, unknown>) => {
    sidebar.props = props
    return <div data-testid="app-sidebar" />
  },
}))
vi.mock("../../../src/components/layout/app-sidebar/sidebar-account", () => ({
  SidebarAccount: () => <div data-testid="account" />,
}))

const { AppSidebarShell } = await import("../../../src/components/layout/AppSidebarShell")
const { setSidebarRailExpanded } = await import("../../../../debate-videos/src/ui/layout/sidebar-rail")

let container: HTMLElement
let root: Root

async function render() {
  await act(async () => {
    root.render(
      <AppSidebarShell>
        <span>page</span>
      </AppSidebarShell>,
    )
  })
}

const layout = () => container.querySelector<HTMLElement>('[data-testid="layout"]')
const rail = () => container.querySelector('[data-testid="rail"]')
const expand = () => container.querySelector<HTMLButtonElement>('button[aria-label="Expand sidebar"]')

beforeEach(() => {
  nav.pathname = "/reason-editor"
  sidebar.props = {}
  setSidebarRailExpanded(false)
  container = document.createElement("div")
  document.body.append(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
})

describe("AppSidebarShell with Debate Editor open", () => {
  it.each(["/reason-editor", "/reason-editor/my-file", "/vcx27/neg/cp/x"])(
    "draws the icon rail beside the editor's own column on %s",
    async (path) => {
      nav.pathname = path
      await render()
      expect(rail()).not.toBeNull()
      expect(layout()!.dataset.rail).toBe("node")
      expect(sidebar.props.docsPanels).toBe(true)
      expect(sidebar.props.onCollapseToRail).toBeUndefined()
    },
  )

  it("swaps the rail for the full tree when it is expanded, and back", async () => {
    await render()
    await act(async () => expand()!.click())

    expect(rail()).toBeNull()
    expect(layout()!.dataset.rail).toBe("null")
    expect(sidebar.props.docsPanels).toBe(false)
    const collapse = sidebar.props.onCollapseToRail as () => void
    expect(collapse).toBeTypeOf("function")

    await act(async () => collapse())
    expect(rail()).not.toBeNull()
    expect(sidebar.props.docsPanels).toBe(true)
  })

  it("starts with the rail again on the next visit to the editor", async () => {
    await render()
    await act(async () => expand()!.click())
    expect(rail()).toBeNull()

    nav.pathname = "/videos/rounds"
    await render()
    nav.pathname = "/reason-editor"
    await render()
    expect(rail()).not.toBeNull()
  })
})

describe("AppSidebarShell off the editor", () => {
  it.each(["/coaching", "/practice/prep", "/research/cards"])(
    "keeps the one wide column, with no rail, on %s",
    async (path) => {
      nav.pathname = path
      await render()
      expect(rail()).toBeNull()
      expect(layout()!.dataset.rail).toBe("undefined")
      expect(sidebar.props.docsPanels).toBe(true)
    },
  )
})
