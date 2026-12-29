/** @vitest-environment jsdom */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test"

const state = vi.hoisted(() => ({
  pathname: "/tools" as string | null,
  framed: false,
  backspace: vi.fn(),
  attach: vi.fn(() => vi.fn()),
}))

vi.mock("next/navigation", () => ({ usePathname: () => state.pathname }))
vi.mock("../../../src/lib/layout/use-framed-document", () => ({ useIsFramedDocument: () => state.framed }))
vi.mock("../../../src/lib/nav/backspace-back", () => ({ useBackspaceBack: state.backspace }))
vi.mock("../../../src/lib/ai/own-ai-key", () => ({ attachOwnAiKey: state.attach }))
vi.mock("sonner", () => ({ Toaster: () => <i data-stub="Toaster" /> }))
vi.mock("@debate-ai/videos", () => ({
  CategoryDockProvider: ({ children }: { children: React.ReactNode }) => <div data-stub="CategoryDockProvider">{children}</div>,
  PersistentVideoPlayer: () => <i data-stub="PersistentVideoPlayer" />,
  SlowSpreadButton: () => <i data-stub="SlowSpreadButton" />,
}))

const stubs = vi.hoisted(() => ({
  stub: (name: string) => () => <i data-stub={name} />,
  names: [
    "CategoryDock",
    "ImpersonationBanner",
    "OneTap",
    "SignInPromptProvider",
    "GuestVideoLimitGate",
    "FirstLoginWelcomeProvider",
    "GlobalCommandPalette",
    "PlanLimitDialog",
    "OwnAiKeyDialog",
    "SubscriptionDialog",
    "ServiceWorkerRegistrar",
    "ToolRecordSyncProvider",
    "DebaterActivityListener",
  ],
  /** Mounted after idle via DeferredChrome — not part of first paint. */
  deferred: ["MixpanelProvider", "ReferralClaimer"] as const,
}))

vi.mock("../../../src/components/layout/CategoryDock", () => ({ CategoryDock: stubs.stub("CategoryDock") }))
vi.mock("../../../src/components/layout/auth/ImpersonationBanner", () => ({ ImpersonationBanner: stubs.stub("ImpersonationBanner") }))
vi.mock("../../../src/components/layout/auth/OneTap", () => ({ OneTap: stubs.stub("OneTap") }))
vi.mock("../../../src/components/layout/auth/SignInPromptProvider", () => ({ SignInPromptProvider: stubs.stub("SignInPromptProvider") }))
vi.mock("../../../src/components/layout/auth/GuestVideoLimitGate", () => ({ GuestVideoLimitGate: stubs.stub("GuestVideoLimitGate") }))
vi.mock("../../../src/components/layout/auth/FirstLoginWelcomeProvider", () => ({
  FirstLoginWelcomeProvider: stubs.stub("FirstLoginWelcomeProvider"),
}))
vi.mock("../../../src/components/layout/command-palette/GlobalCommandPalette", () => ({
  GlobalCommandPalette: stubs.stub("GlobalCommandPalette"),
}))
vi.mock("../../../src/components/pricing/PlanLimitDialog", () => ({ PlanLimitDialog: stubs.stub("PlanLimitDialog") }))
vi.mock("../../../src/components/pricing/OwnAiKeyDialog", () => ({ OwnAiKeyDialog: stubs.stub("OwnAiKeyDialog") }))
vi.mock("../../../src/components/pricing/SubscriptionDialog", () => ({ SubscriptionDialog: stubs.stub("SubscriptionDialog") }))
vi.mock("../../../src/components/referrals/ReferralDialog", () => ({ ReferralDialog: stubs.stub("ReferralDialog") }))
vi.mock("../../../src/components/referrals/ReferralInviteDialog", () => ({
  ReferralInviteDialog: stubs.stub("ReferralInviteDialog"),
}))
vi.mock("../../../src/components/referrals/ReferralClaimer", () => ({ ReferralClaimer: stubs.stub("ReferralClaimer") }))
vi.mock("../../../src/components/layout/providers/ServiceWorkerRegistrar", () => ({
  ServiceWorkerRegistrar: stubs.stub("ServiceWorkerRegistrar"),
}))
vi.mock("../../../src/components/analytics/MixpanelProvider", () => ({ MixpanelProvider: stubs.stub("MixpanelProvider") }))
vi.mock("../../../src/components/layout/providers/ToolRecordSyncProvider", () => ({
  ToolRecordSyncProvider: stubs.stub("ToolRecordSyncProvider"),
}))
vi.mock("../../../src/components/layout/providers/DebaterActivityListener", () => ({
  DebaterActivityListener: stubs.stub("DebaterActivityListener"),
}))
vi.mock("../../../src/components/layout/providers/ReasonDocsWithSession", () => ({
  ReasonDocsWithSession: ({ children }: { children: React.ReactNode }) => <div data-stub="ReasonDocsWithSession">{children}</div>,
}))
vi.mock("../../../src/components/layout/AppSidebarShell", () => ({
  AppSidebarShell: ({ children, always }: { children: React.ReactNode; always?: boolean }) => (
    <div data-stub="AppSidebarShell" data-always={String(!!always)}>
      {children}
    </div>
  ),
}))
vi.mock("../../../src/components/layout/PageTransition", () => ({
  PageTransition: ({ children }: { children: React.ReactNode }) => <div data-stub="PageTransition">{children}</div>,
}))

import { AppShell } from "../../../src/components/layout/AppShell"
import { DocsAppChrome } from "../../../src/components/layout/DocsAppChrome"
import { cleanup, installDomShims, mount } from "../../helpers/dom"

const originalLocation = window.location
const location = { origin: originalLocation.origin, reload: vi.fn(), assign: vi.fn() }

const present = (name: string) => document.querySelector(`[data-stub="${name}"]`) !== null

beforeAll(installDomShims)
beforeEach(() => {
  state.pathname = "/tools"
  state.framed = false
  state.backspace.mockClear()
  state.attach.mockClear()
  location.reload.mockClear()
  location.assign.mockClear()
  Object.defineProperty(window, "location", { configurable: true, value: location })
  // DeferredChrome waits on idle; fire immediately so chrome assertions stay sync.
  vi.stubGlobal("requestIdleCallback", (cb: () => void) => {
    cb()
    return 1
  })
  vi.stubGlobal("cancelIdleCallback", vi.fn())
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  Object.defineProperty(window, "location", { configurable: true, value: originalLocation })
})

describe("AppShell", () => {
  it("wraps a normal page in the full chrome", () => {
    mount(
      <AppShell>
        <p>page</p>
      </AppShell>,
    )
    for (const name of stubs.names) expect(present(name), name).toBe(true)
    for (const name of stubs.deferred) expect(present(name), name).toBe(true)
    expect(present("PersistentVideoPlayer")).toBe(true)
    expect(document.querySelector('[data-stub="PageTransition"]')?.textContent).toBe("page")
    expect(state.backspace).toHaveBeenLastCalledWith(true)
    expect(location.reload).not.toHaveBeenCalled()
  })

  it("pads the scroller for the phone dock on an ordinary page", () => {
    mount(
      <AppShell>
        <p>page</p>
      </AppShell>,
    )
    const scroller = document.querySelector("[data-app-scroller]")!
    expect(scroller.className).toContain("pb-[calc(88px+env(safe-area-inset-bottom))]")
    expect(scroller.className).toContain("md:pb-0")
  })

  it("sizes the app scroller to the content column, not 100vw", () => {
    mount(
      <AppShell>
        <p>page</p>
      </AppShell>,
    )
    const scroller = document.querySelector("[data-app-scroller]")!
    // `w-screen` (100vw) includes the scrollbar gutter and forced a horizontal
    // page scroll; the shell must stay within the layout width instead.
    expect(scroller.className).toMatch(/\bw-full\b/)
    expect(scroller.className).toMatch(/\bmin-w-0\b/)
    expect(scroller.className).not.toMatch(/\bw-screen\b/)
    expect(scroller.className).toMatch(/\boverflow-x-clip\b/)
  })

  it("leaves the scroller unpadded on /settings, which keeps clear of the dock itself", () => {
    state.pathname = "/settings"
    mount(
      <AppShell>
        <p>settings</p>
      </AppShell>,
    )
    const scroller = document.querySelector("[data-app-scroller]")!
    expect(scroller.className).not.toMatch(/\bpb-|md:pb-/)
    expect(present("CategoryDock")).toBe(true)
  })

  it("locks outer Y overflow on /settings above the stacked-sidebar breakpoint", () => {
    state.pathname = "/settings"
    mount(
      <AppShell>
        <p>settings</p>
      </AppShell>,
    )
    const scroller = document.querySelector("[data-app-scroller]")!
    // Pane-internal scroll only at desktop/tablet widths; ≤640px the page
    // grows with a stacked sidebar and needs the outer scroller again.
    expect(scroller.className).toMatch(/\boverflow-y-hidden\b/)
    expect(scroller.className).toMatch(/\bmax-\[640px\]:overflow-y-auto\b/)
  })

  it("renders the framed variant without the dock, sidebar and player", () => {
    state.framed = true
    mount(
      <AppShell>
        <p>framed page</p>
      </AppShell>,
    )
    expect(document.body.textContent).toContain("framed page")
    expect(present("CategoryDock")).toBe(false)
    expect(present("AppSidebarShell")).toBe(false)
    expect(present("PersistentVideoPlayer")).toBe(false)
    for (const name of ["ToolRecordSyncProvider", "DebaterActivityListener", "GlobalCommandPalette", "MixpanelProvider", "Toaster"]) {
      expect(present(name), name).toBe(true)
    }
    expect(state.backspace).toHaveBeenLastCalledWith(false)
    // body is overflow-hidden; the framed column must be the Y scroller so
    // embed chrome under a watch-page player stays reachable.
    const scroller = document.querySelector("[data-embed-scroll]") as HTMLElement | null
    expect(scroller).toBeTruthy()
    expect(scroller!.className).toContain("overflow-y-auto")
    expect(scroller!.className).toContain("min-h-[100vh]")
  })

  it("gives the mini player window just its page", () => {
    state.pathname = "/videos/mini/abc"
    mount(
      <AppShell>
        <p>mini</p>
      </AppShell>,
    )
    expect(document.body.textContent).toBe("mini")
    expect(state.backspace).toHaveBeenLastCalledWith(false)
  })

  it("keeps the docs inside the app sidebar chrome", () => {
    state.pathname = "/docs/intro"
    mount(
      <AppShell>
        <p>docs page</p>
      </AppShell>,
    )
    expect(document.querySelector('[data-stub="AppSidebarShell"]')?.getAttribute("data-always")).toBe("true")
    expect(present("PersistentVideoPlayer")).toBe(false)
    expect(location.reload).not.toHaveBeenCalled()
  })

  it("reloads when a document that started on the docs navigates out of them", () => {
    state.pathname = "/docs/intro"
    const view = mount(
      <AppShell>
        <p>docs page</p>
      </AppShell>,
    )
    state.pathname = "/tools"
    view.rerender(
      <AppShell>
        <p>docs page</p>
      </AppShell>,
    )
    expect(location.reload).toHaveBeenCalledTimes(1)
  })

  it("tolerates a missing pathname", () => {
    state.pathname = null
    mount(
      <AppShell>
        <p>page</p>
      </AppShell>,
    )
    expect(present("CategoryDock")).toBe(true)
  })
})

describe("DocsAppChrome", () => {
  function clickAnchor(href: string, init: MouseEventInit & { target?: string; download?: boolean } = {}) {
    const { target, download, ...mouse } = init
    const view = mount(
      <DocsAppChrome>
        <a href={href} target={target} download={download ? "" : undefined} onClick={(event) => event.preventDefault()}>
          <span id="inner">link</span>
        </a>
        <p id="plain">text</p>
      </DocsAppChrome>,
    )
    const inner = view.container.querySelector("#inner")!
    const event = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0, ...mouse })
    inner.dispatchEvent(event)
    return event
  }

  it("attaches the own-key fetch wrapper and detaches it on unmount", () => {
    const detach = vi.fn()
    state.attach.mockReturnValueOnce(detach)
    const view = mount(<DocsAppChrome>docs</DocsAppChrome>)
    expect(state.attach).toHaveBeenCalledTimes(1)
    expect(present("ToolRecordSyncProvider")).toBe(true)
    expect(present("Toaster")).toBe(true)
    view.unmount()
    expect(detach).toHaveBeenCalledTimes(1)
  })

  it("turns a link out of the docs into a real page load", () => {
    const event = clickAnchor("/tools/timer")
    expect(event.defaultPrevented).toBe(true)
    expect(location.assign).toHaveBeenCalledWith(`${originalLocation.origin}/tools/timer`)
  })

  it("leaves links that stay in the docs alone", () => {
    clickAnchor("/docs/other")
    expect(location.assign).not.toHaveBeenCalled()
  })

  it("leaves new-tab, download and modified clicks alone", () => {
    clickAnchor("/tools/timer", { target: "_blank" })
    clickAnchor("/tools/timer", { download: true })
    clickAnchor("/tools/timer", { ctrlKey: true })
    expect(location.assign).not.toHaveBeenCalled()
  })

  it("ignores clicks that are not on a link", () => {
    const view = mount(
      <DocsAppChrome>
        <p id="plain">text</p>
      </DocsAppChrome>,
    )
    view.container.querySelector("#plain")!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }))
    expect(location.assign).not.toHaveBeenCalled()
  })

  it("ignores clicks an outer handler already claimed", () => {
    const view = mount(
      <div onClickCapture={(event) => event.preventDefault()}>
        <DocsAppChrome>
          <a href="/tools/timer">x</a>
        </DocsAppChrome>
      </div>,
    )
    view.container.querySelector("a")!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }))
    expect(location.assign).not.toHaveBeenCalled()
  })
})
