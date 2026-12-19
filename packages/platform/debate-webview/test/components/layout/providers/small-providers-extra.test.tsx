/** @vitest-environment jsdom */
import { act } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"

const mocks = vi.hoisted(() => ({
  pathname: "/tools" as string | null,
  session: { user: null as null | Record<string, string>, isAuthenticated: false, isLoading: false },
  initMixpanel: vi.fn(),
  trackPageView: vi.fn(),
  identifyUser: vi.fn(),
  applyFontFamily: vi.fn(),
  readLocalFontFamily: vi.fn(() => "serif"),
  installListener: vi.fn(() => vi.fn()),
  installNotifications: vi.fn(() => vi.fn()),
  setDebaterXpToast: vi.fn(),
  toolRecordSync: vi.fn(),
  routeLoading: vi.fn(),
  overlayProps: [] as Array<Record<string, unknown>>,
  sessionProviderProps: [] as Array<Record<string, unknown>>,
}))

vi.mock("next/navigation", () => ({ usePathname: () => mocks.pathname }))
vi.mock("../../../../src/lib/hooks/useSession", () => ({ useSession: () => mocks.session }))
vi.mock("../../../../src/lib/analytics/mixpanel", () => ({
  initMixpanel: mocks.initMixpanel,
  trackPageView: mocks.trackPageView,
  identifyUser: mocks.identifyUser,
}))
vi.mock("@debate-ai/round", () => ({
  applyFontFamily: mocks.applyFontFamily,
  readLocalFontFamily: mocks.readLocalFontFamily,
}))
vi.mock("@debate-ai/community", () => ({
  installDebaterActivityListener: mocks.installListener,
  installDebaterXpNotifications: mocks.installNotifications,
  setDebaterXpToast: mocks.setDebaterXpToast,
}))
vi.mock("sonner", () => ({ toast: { success: vi.fn() } }))
vi.mock("../../../../src/lib/hooks/useToolRecordSync", () => ({ useToolRecordSync: mocks.toolRecordSync }))
vi.mock("../../../../src/lib/ui/use-route-loading", () => ({ useRouteLoading: mocks.routeLoading }))
vi.mock("../../../../src/components/ui/RouteProgressBar", () => ({ RouteProgressBar: () => <i data-stub="progress" /> }))
vi.mock("../../../../src/components/ui/LoadingOverlay", () => ({
  LoadingOverlay: (props: Record<string, unknown>) => {
    mocks.overlayProps.push(props)
    return <i data-stub="overlay" />
  },
}))
vi.mock("@debate-ai/reason-docs/session", () => ({
  ReasonSessionProvider: ({ session, children }: { session: Record<string, unknown>; children: React.ReactNode }) => {
    mocks.sessionProviderProps.push(session)
    return <div data-stub="session">{children}</div>
  },
}))
vi.mock("@debate-ai/reason-docs/docs/ReasonDocsProvider", () => ({
  ReasonDocsProvider: ({ children }: { children: React.ReactNode }) => <div data-stub="docs">{children}</div>,
}))

import { MixpanelProvider } from "../../../../src/components/analytics/MixpanelProvider"
import { FontProvider } from "../../../../src/components/layout/providers/FontProvider"
import { LoadingProvider } from "../../../../src/components/layout/providers/LoadingProvider"
import { ReasonDocsWithSession } from "../../../../src/components/layout/providers/ReasonDocsWithSession"
import { toolDataExportHref } from "../../../../src/lib/tools/tool-data-export"
import { DebaterActivityListener } from "../../../../src/components/layout/providers/DebaterActivityListener"
import { ToolRecordSyncProvider } from "../../../../src/components/layout/providers/ToolRecordSyncProvider"
import { ThemeProvider } from "../../../../src/components/theme/ThemeProvider"
import { useLoadingStore } from "../../../../src/lib/ui/loading-store"
import { cleanup, installDomShims, mount } from "../../../helpers/dom"

beforeEach(() => {
  installDomShims()
  mocks.pathname = "/tools"
  mocks.session = { user: null, isAuthenticated: false, isLoading: false }
  mocks.overlayProps.length = 0
  mocks.sessionProviderProps.length = 0
  for (const fn of [
    mocks.initMixpanel,
    mocks.trackPageView,
    mocks.identifyUser,
    mocks.applyFontFamily,
    mocks.installListener,
    mocks.toolRecordSync,
    mocks.routeLoading,
  ]) {
    fn.mockClear()
  }
  useLoadingStore.setState({ isActive: false, label: null, passthrough: false, depth: 0 })
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe("MixpanelProvider", () => {
  it("initialises once and tracks the page view without identifying a guest", () => {
    const view = mount(<MixpanelProvider />)
    expect(view.container.innerHTML).toBe("")
    expect(mocks.initMixpanel).toHaveBeenCalledTimes(1)
    expect(mocks.trackPageView).toHaveBeenCalledWith("/tools")
    expect(mocks.identifyUser).not.toHaveBeenCalled()
  })

  it("does not track a page view without a pathname", () => {
    mocks.pathname = null
    mount(<MixpanelProvider />)
    expect(mocks.trackPageView).not.toHaveBeenCalled()
  })

  it("identifies a signed-in user with their profile", () => {
    mocks.session = {
      user: { id: "u1", name: "Ada", email: "ada@example.com", image: "https://img/a.png" },
      isAuthenticated: true,
      isLoading: false,
    }
    mount(<MixpanelProvider />)
    expect(mocks.identifyUser).toHaveBeenCalledWith("u1", {
      $name: "Ada",
      $email: "ada@example.com",
      $avatar: "https://img/a.png",
    })
  })

  it("does not identify an authenticated session that has no user id", () => {
    mocks.session = { user: {}, isAuthenticated: true, isLoading: false }
    mount(<MixpanelProvider />)
    expect(mocks.identifyUser).not.toHaveBeenCalled()
  })

  it("tracks again when the route changes", () => {
    const view = mount(<MixpanelProvider />)
    mocks.pathname = "/videos"
    view.rerender(<MixpanelProvider />)
    expect(mocks.trackPageView).toHaveBeenLastCalledWith("/videos")
    expect(mocks.initMixpanel).toHaveBeenCalledTimes(1)
  })
})

describe("FontProvider", () => {
  it("applies the stored font now and on client-config and storage events, then detaches", () => {
    const view = mount(
      <FontProvider>
        <p>child</p>
      </FontProvider>,
    )
    expect(view.container.querySelector("[data-font-provider]")?.textContent).toBe("child")
    expect(mocks.applyFontFamily).toHaveBeenCalledWith("serif")
    expect(mocks.applyFontFamily).toHaveBeenCalledTimes(1)
    act(() => {
      window.dispatchEvent(new Event("client-config-changed"))
      window.dispatchEvent(new Event("storage"))
    })
    expect(mocks.applyFontFamily).toHaveBeenCalledTimes(3)
    view.unmount()
    act(() => {
      window.dispatchEvent(new Event("storage"))
    })
    expect(mocks.applyFontFamily).toHaveBeenCalledTimes(3)
  })

  it("renders without children", () => {
    const view = mount(<FontProvider />)
    expect(view.container.querySelector("[data-font-provider]")?.textContent).toBe("")
  })
})

describe("LoadingProvider", () => {
  it("arms route loading and passes an idle store to the overlay", () => {
    mount(<LoadingProvider />)
    expect(mocks.routeLoading).toHaveBeenCalled()
    expect(mocks.overlayProps.at(-1)).toMatchObject({
      active: false,
      label: undefined,
      fadeOutMs: 400,
      showDelayMs: 1000,
      passthrough: false,
    })
  })

  it("forwards an active, labelled, passthrough load", () => {
    useLoadingStore.setState({ isActive: true, label: "Saving", passthrough: true, depth: 1 })
    mount(<LoadingProvider />)
    expect(mocks.overlayProps.at(-1)).toMatchObject({ active: true, label: "Saving", passthrough: true })
  })
})

describe("ReasonDocsWithSession", () => {
  it("hands the live session to the docs providers and memoises it", () => {
    const user = { id: "u1" }
    mocks.session = { user: user as never, isAuthenticated: true, isLoading: false }
    const view = mount(
      <ReasonDocsWithSession>
        <p>editor</p>
      </ReasonDocsWithSession>,
    )
    expect(view.container.textContent).toBe("editor")
    expect(mocks.sessionProviderProps.at(-1)).toMatchObject({ isAuthenticated: true, isLoading: false, user })
  })

  it("hands the docs sidebar the Reason Editor's whole-tool download link", () => {
    mount(
      <ReasonDocsWithSession>
        <p>editor</p>
      </ReasonDocsWithSession>,
    )
    const href = String(mocks.sessionProviderProps.at(-1)?.accountExportHref)
    expect(href).toBe(toolDataExportHref("/reason-editor", "Reason Editor"))
    const params = new URL(href, "https://debate-ai.com").searchParams
    expect(params.get("export")).toBe("tool")
    expect(params.getAll("kind")).toEqual(["docs"])
    expect(params.getAll("table")).toEqual(["quickCards", "learnDecks", "learnCards"])
    expect(params.get("name")).toBe("Reason Editor")
  })
})

describe("DebaterActivityListener", () => {
  it("installs the listener and removes it on unmount", () => {
    const remove = vi.fn()
    mocks.installListener.mockReturnValueOnce(remove)
    const view = mount(<DebaterActivityListener />)
    expect(view.container.innerHTML).toBe("")
    expect(mocks.installListener).toHaveBeenCalledTimes(1)
    view.unmount()
    expect(remove).toHaveBeenCalledTimes(1)
  })
})

describe("ToolRecordSyncProvider", () => {
  it("mounts the sync hook and renders nothing", () => {
    const view = mount(<ToolRecordSyncProvider />)
    expect(view.container.innerHTML).toBe("")
    expect(mocks.toolRecordSync).toHaveBeenCalled()
  })
})

describe("ThemeProvider", () => {
  it("renders its children inside the next-themes provider", () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    const view = mount(
      <ThemeProvider attribute="class" defaultTheme="light">
        <p>themed</p>
      </ThemeProvider>,
    )
    expect(view.container.querySelector("p")?.textContent).toBe("themed")
  })
})
