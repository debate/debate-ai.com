/** @vitest-environment jsdom */
/**
 * @fileoverview `AppSidebarShell` defaults to the labelled icon rail globally;
 * expanding swaps it for the full tree, editor / docs / nested cards tools keep
 * a secondary column beside the rail, and cite search plus ordinary routes
 * hide the wide column until expanded.
 */

import { act, type ReactNode } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const nav = vi.hoisted(() => ({ pathname: "/research", hidden: false }))
const sidebar = vi.hoisted(() => ({ props: {} as Record<string, unknown> }))
const layoutProps = vi.hoisted(() => ({ last: {} as Record<string, unknown> }))

vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname }))

const collapse = vi.hoisted(() => ({ setSidebarCollapsed: vi.fn() }))

vi.mock("@debate-ai/videos", async () => {
  const rail = await import("../../../../../videos/debate-videos/src/ui/layout/sidebar-rail")
  const { isGenericToolSidebarRoute, ownsItsLayout } = await import(
    "../../../../../videos/debate-videos/src/components/navigation/sidebar-nav/sidebar-routes"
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
      autoCollapse,
      children,
    }: {
      rail?: ReactNode
      sidebar: ReactNode
      footer?: ReactNode
      collapsedFooter?: ReactNode
      autoCollapse?: boolean
      children: ReactNode
    }) => {
      layoutProps.last = { autoCollapse: !!autoCollapse }
      return (
        <div
          data-testid="layout"
          data-rail={railNode === undefined ? "undefined" : railNode === null ? "null" : "node"}
          data-auto-collapse={String(!!autoCollapse)}
        >
          {railNode}
          <aside>
            {sidebarNode}
            <div data-testid="footer-slot">{footer}</div>
          </aside>
          {collapsedFooter != null && <div data-testid="collapsed-footer-slot">{collapsedFooter}</div>}
          <main>{children}</main>
        </div>
      )
    },
    SidebarIconRail: ({ footer }: { footer?: ReactNode }) => (
      <nav data-testid="rail">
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
const { setSidebarRailExpanded } = await import("../../../../../videos/debate-videos/src/ui/layout/sidebar-rail")

let container: HTMLElement
let root: Root

async function render(always = false) {
  await act(async () => {
    root.render(
      <AppSidebarShell always={always}>
        <span>page</span>
      </AppSidebarShell>,
    )
  })
}

const layout = () => container.querySelector<HTMLElement>('[data-testid="layout"]')
const rail = () => container.querySelector('[data-testid="rail"]')
async function expandRail() {
  await act(async () => setSidebarRailExpanded(true))
}

beforeEach(() => {
  nav.pathname = "/research"
  nav.hidden = false
  sidebar.props = {}
  layoutProps.last = {}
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

describe("AppSidebarShell defaults to the icon rail", () => {
  it.each(["/research", "/coaching", "/tournament", "/reason-editor", "/research/cards", "/cite/Brooks23nytimes"])(
    "draws the labelled icon rail on %s",
    async (path) => {
      nav.pathname = path
      await render()
      expect(rail()).not.toBeNull()
      expect(layout()!.dataset.rail).toBe("node")
      expect(container.querySelector('button[aria-label="Expand sidebar"]')).toBeNull()
    },
  )

  it("hides the wide column on ordinary routes until expanded", async () => {
    nav.pathname = "/tournament"
    await render()
    expect(layout()!.dataset.autoCollapse).toBe("true")
    expect(sidebar.props.onCollapseToRail).toBeUndefined()
    expect(sidebar.props.teamworkNav).toBe(false)
  })

  it("keeps a secondary Teamwork column beside the rail on /research", async () => {
    nav.pathname = "/research"
    await render()
    expect(layout()!.dataset.autoCollapse).toBe("false")
    expect(sidebar.props.teamworkNav).toBe(true)
    expect(sidebar.props.practiceNav).toBe(false)
    expect(collapse.setSidebarCollapsed).toHaveBeenCalledWith(false)
  })

  it("keeps a secondary Practice column beside the rail on /practice/debates", async () => {
    nav.pathname = "/practice/debates"
    await render()
    expect(layout()!.dataset.autoCollapse).toBe("false")
    expect(sidebar.props.practiceNav).toBe(true)
    expect(sidebar.props.teamworkNav).toBe(false)
    expect(collapse.setSidebarCollapsed).toHaveBeenCalledWith(false)
  })

  it("keeps the secondary Teamwork column beside the rail on /research/market", async () => {
    nav.pathname = "/research/market"
    await render()
    expect(layout()!.dataset.autoCollapse).toBe("false")
    expect(sidebar.props.teamworkNav).toBe(true)
    expect(collapse.setSidebarCollapsed).toHaveBeenCalledWith(false)
  })

  it("hides the wide column beside the rail on cite search", async () => {
    nav.pathname = "/research/cards"
    await render()
    expect(layout()!.dataset.autoCollapse).toBe("true")
    expect(sidebar.props.teamworkNav).toBe(false)
    expect(collapse.setSidebarCollapsed).not.toHaveBeenCalled()

    collapse.setSidebarCollapsed.mockClear()
    nav.pathname = "/cite/Brooks23nytimes"
    await render()
    expect(layout()!.dataset.autoCollapse).toBe("true")
    expect(collapse.setSidebarCollapsed).not.toHaveBeenCalled()
  })

  it("keeps a secondary column beside the rail on nested cards tools and docs", async () => {
    nav.pathname = "/research/cards/library"
    await render()
    expect(layout()!.dataset.autoCollapse).toBe("false")
    expect(sidebar.props.teamworkNav).toBe(false)
    expect(collapse.setSidebarCollapsed).toHaveBeenCalledWith(false)

    collapse.setSidebarCollapsed.mockClear()
    nav.pathname = "/docs/features/timers"
    await render(true)
    expect(layout()!.dataset.autoCollapse).toBe("false")
    expect(collapse.setSidebarCollapsed).toHaveBeenCalledWith(false)
  })

  it("swaps the rail for the full tree when expanded, and back", async () => {
    nav.pathname = "/tournament"
    await render()
    expect(container.querySelector('button[aria-label="Expand sidebar"]')).toBeNull()
    await expandRail()

    expect(rail()).toBeNull()
    expect(layout()!.dataset.rail).toBe("null")
    expect(layout()!.dataset.autoCollapse).toBe("false")
    const collapseToRail = sidebar.props.onCollapseToRail as () => void
    expect(collapseToRail).toBeTypeOf("function")

    await act(async () => collapseToRail())
    expect(rail()).not.toBeNull()
  })

  it("swaps Teamwork's section list for the library tree when the rail expands", async () => {
    nav.pathname = "/research"
    await render()
    expect(sidebar.props.teamworkNav).toBe(true)

    await expandRail()
    expect(sidebar.props.teamworkNav).toBe(false)
    expect(sidebar.props.onCollapseToRail).toBeTypeOf("function")
  })

  it("swaps Practice's section list for the library tree when the rail expands", async () => {
    nav.pathname = "/practice/debates"
    await render()
    expect(sidebar.props.practiceNav).toBe(true)

    await expandRail()
    expect(sidebar.props.practiceNav).toBe(false)
    expect(sidebar.props.onCollapseToRail).toBeTypeOf("function")
  })

  it("keeps the expand choice across ordinary navigations", async () => {
    await render()
    await expandRail()
    expect(rail()).toBeNull()

    nav.pathname = "/tournament"
    await render()
    expect(rail()).toBeNull()
    expect(layout()!.dataset.rail).toBe("null")
  })
})

describe("AppSidebarShell with Debate Editor open", () => {
  it.each(["/reason-editor", "/reason-editor/my-file", "/vcx27/neg/cp/x"])(
    "draws the icon rail beside the editor's own column on %s",
    async (path) => {
      nav.pathname = path
      await render()
      expect(rail()).not.toBeNull()
      expect(layout()!.dataset.rail).toBe("node")
      expect(layout()!.dataset.autoCollapse).toBe("false")
      expect(sidebar.props.docsPanels).toBe(true)
    },
  )

  it("hides docs panels while the editor has the full tree expanded", async () => {
    nav.pathname = "/reason-editor"
    await render()
    await expandRail()
    expect(sidebar.props.docsPanels).toBe(false)
    expect(sidebar.props.onCollapseToRail).toBeTypeOf("function")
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

  it("lets the rail carry the compact row while the wide column is hidden", async () => {
    nav.pathname = "/tournament"
    await render()
    expect(container.querySelector('[data-testid="rail-footer"] [data-testid="account-compact"]')).not.toBeNull()
  })

  it("lets the rail carry the compact account row on cite search", async () => {
    nav.pathname = "/research/cards"
    await render()
    expect(container.querySelector('[data-testid="rail-footer"] [data-testid="account-compact"]')).not.toBeNull()
  })

  it("pins the full account row under Teamwork's secondary column", async () => {
    nav.pathname = "/research"
    await render()
    expect(account()).not.toBeNull()
    expect(container.querySelector('[data-testid="rail-footer"]')).toBeNull()
  })

  it("pins the full account row under Practice's secondary column", async () => {
    nav.pathname = "/practice/debates"
    await render()
    expect(account()).not.toBeNull()
    expect(container.querySelector('[data-testid="rail-footer"]')).toBeNull()
  })

  it("hands a page with its own sidebar the rail, not the collapsed strip", async () => {
    nav.pathname = "/debate"
    await render()
    expect(rail()).not.toBeNull()
    expect(container.querySelector('[data-testid="collapsed-footer-slot"]')).toBeNull()
    expect(container.querySelector('[data-testid="rail-footer"] [data-testid="account-compact"]')).not.toBeNull()
  })
})
