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

const nav = vi.hoisted(() => ({ pathname: "/reason-editor", hidden: false }))
const sidebar = vi.hoisted(() => ({ props: {} as Record<string, unknown> }))

vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname }))

const collapse = vi.hoisted(() => ({ setSidebarCollapsed: vi.fn() }))

vi.mock("@debate-ai/videos", async () => {
  const rail = await import("../../../../debate-videos/src/ui/layout/sidebar-rail")
  const { isGenericToolSidebarRoute, ownsItsLayout } = await import(
    "../../../../debate-videos/src/components/navigation/sidebar-nav/sidebar-routes"
  )
  return {
    ...rail,
    isGenericToolSidebarRoute,
    ownsItsLayout,
    setSidebarCollapsed: collapse.setSidebarCollapsed,
    useSidebarCollapsed: () => nav.hidden,
    ResizableSidebarLayout: ({
      rail: railNode,
      sidebar: sidebarNode,
      footer,
      collapsedFooter,
      children,
    }: {
      rail?: ReactNode
      sidebar: ReactNode
      footer?: ReactNode
      collapsedFooter?: ReactNode
      children: ReactNode
    }) => (
      <div data-testid="layout" data-rail={railNode === undefined ? "undefined" : railNode === null ? "null" : "node"}>
        {railNode}
        <aside>
          {sidebarNode}
          <div data-testid="footer-slot">{footer}</div>
        </aside>
        {collapsedFooter != null && <div data-testid="collapsed-footer-slot">{collapsedFooter}</div>}
        <main>{children}</main>
      </div>
    ),
    SidebarIconRail: ({ onExpand, footer }: { onExpand?: () => void; footer?: ReactNode }) => (
      <nav data-testid="rail">
        <button type="button" aria-label="Expand sidebar" onClick={onExpand} />
        {footer != null && <div data-testid="rail-footer">{footer}</div>}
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
  SidebarAccount: ({ compact }: { compact?: boolean }) => (
    <div data-testid={compact ? "account-compact" : "account"} />
  ),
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
  nav.hidden = false
  sidebar.props = {}
  collapse.setSidebarCollapsed.mockClear()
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
  it.each(["/coaching", "/research", "/research/cards"])(
    "keeps the one wide column, with no rail, on %s",
    async (path) => {
      nav.pathname = path
      await render()
      expect(rail()).toBeNull()
      expect(layout()!.dataset.rail).toBe("undefined")
      expect(sidebar.props.docsPanels).toBe(true)
    },
  )

  it("opens the Research Workspace column if it was hidden", async () => {
    nav.pathname = "/research/cards"
    await render()
    expect(collapse.setSidebarCollapsed).toHaveBeenCalledWith(false)
  })

  it("opens the docs chrome column so MDX pages keep Learning navigation visible", async () => {
    nav.pathname = "/docs/features/timers"
    await act(async () => {
      root.render(
        <AppSidebarShell always>
          <span>mdx</span>
        </AppSidebarShell>,
      )
    })
    expect(layout()).not.toBeNull()
    expect(collapse.setSidebarCollapsed).toHaveBeenCalledWith(false)
  })
})

describe("AppSidebarShell keeps the account row on screen", () => {
  const account = () => container.querySelector('[data-testid="footer-slot"] [data-testid="account"]')

  it.each(["/reason-editor", "/settings", "/settings/research", "/coaching"])(
    "pins the full account row under the wide column on %s",
    async (path) => {
      nav.pathname = path
      await render()
      expect(account()).not.toBeNull()
    },
  )

  it("lets the editor's rail carry the compact row while the wide column is hidden", async () => {
    nav.hidden = true
    await render()
    expect(container.querySelector('[data-testid="rail-footer"] [data-testid="account-compact"]')).not.toBeNull()
  })

  it("leaves the rail without a second account row while the wide column is shown", async () => {
    await render()
    expect(container.querySelector('[data-testid="rail-footer"]')).toBeNull()
    expect(account()).not.toBeNull()
  })

  it("hands a page with its own sidebar the compact row for the strip beside it", async () => {
    nav.pathname = "/debate"
    await render()
    expect(container.querySelector('[data-testid="collapsed-footer-slot"] [data-testid="account-compact"]')).not.toBeNull()
    expect(account()).not.toBeNull()
  })

  it("gives no strip to a page that has the wide column", async () => {
    nav.pathname = "/settings"
    await render()
    expect(container.querySelector('[data-testid="collapsed-footer-slot"]')).toBeNull()
  })
})
