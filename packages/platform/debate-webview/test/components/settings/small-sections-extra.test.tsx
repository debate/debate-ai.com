/** @vitest-environment jsdom */
import { renderToString } from "react-dom/server"
import { act } from "react"
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test"

import { cleanup, flush, installDomShims, mount } from "../../helpers/dom"

const state = vi.hoisted(() => ({
  animations: true,
  animationListener: null as null | (() => void),
  unsubscribe: vi.fn(),
  setAnimations: vi.fn(),
  mascots: true,
  logos: false,
  setArt: vi.fn(),
}))

vi.mock("@debate-ai/videos", () => ({
  readSidebarIconAnimations: () => state.animations,
  setSidebarIconAnimations: state.setAnimations,
  subscribeSidebarIconAnimations: (listener: () => void) => {
    state.animationListener = listener
    return state.unsubscribe
  },
}))
vi.mock("@debate-ai/rankings/src/leaderboard/lib/school-art-settings", () => ({
  useShowSchoolMascots: () => state.mascots,
  useShowSchoolLogos: () => state.logos,
  setSchoolArtSetting: state.setArt,
}))
vi.mock("@debate-ai/qwksearch/components/base-url", () => ({}))
vi.mock("@debate-ai/qwksearch/components/Providers", () => ({
  QwksearchProviders: ({ children }: { children: React.ReactNode }) => <div data-testid="providers">{children}</div>,
}))
vi.mock("@debate-ai/qwksearch/components/Settings/ResearchSettingsSection", () => ({
  default: ({ sectionKey }: { sectionKey: string }) => <div data-testid="research-section">{sectionKey}</div>,
}))
vi.mock("../../../src/ui/loaders/AnimatedLoader", () => ({ AnimatedLoader: () => <i data-testid="loader" /> }))

import { SidebarIconAnimationsSection } from "../../../src/components/settings/sections/SidebarIconAnimationsSection"
import { SchoolArtSection } from "../../../src/components/settings/sections/SchoolArtSection"
import { ResearchSettingsTab } from "../../../src/components/settings/ResearchSettingsTab"

beforeAll(installDomShims)
beforeEach(() => {
  state.animations = true
  state.mascots = true
  state.logos = false
  state.unsubscribe.mockClear()
  state.setAnimations.mockClear()
  state.setArt.mockClear()
})
afterEach(cleanup)

const toggle = (id: string) => document.getElementById(id) as HTMLButtonElement

describe("SidebarIconAnimationsSection", () => {
  it("reflects the stored setting and writes a change back", () => {
    state.animations = false
    mount(<SidebarIconAnimationsSection />)
    expect(toggle("settings-sidebar-icon-animations").getAttribute("aria-checked")).toBe("false")
    act(() => toggle("settings-sidebar-icon-animations").click())
    expect(state.setAnimations).toHaveBeenCalledWith(true)
    expect(toggle("settings-sidebar-icon-animations").getAttribute("aria-checked")).toBe("true")
  })

  it("re-reads when another tab changes it and unsubscribes on unmount", () => {
    const view = mount(<SidebarIconAnimationsSection />)
    expect(toggle("settings-sidebar-icon-animations").getAttribute("aria-checked")).toBe("true")
    state.animations = false
    act(() => state.animationListener!())
    expect(toggle("settings-sidebar-icon-animations").getAttribute("aria-checked")).toBe("false")
    view.unmount()
    expect(state.unsubscribe).toHaveBeenCalledTimes(1)
  })
})

describe("SchoolArtSection", () => {
  it("shows both toggles from the stored settings", () => {
    mount(<SchoolArtSection />)
    expect(toggle("settings-show-school-mascots").getAttribute("aria-checked")).toBe("true")
    expect(toggle("settings-show-school-logos").getAttribute("aria-checked")).toBe("false")
  })

  it("writes each toggle under its own key", () => {
    mount(<SchoolArtSection />)
    act(() => toggle("settings-show-school-mascots").click())
    expect(state.setArt).toHaveBeenLastCalledWith("mascots", false)
    act(() => toggle("settings-show-school-logos").click())
    expect(state.setArt).toHaveBeenLastCalledWith("logos", true)
  })
})

describe("ResearchSettingsTab", () => {
  it("renders only the loader on the server", () => {
    const html = renderToString(<ResearchSettingsTab section="models" />)
    expect(html).toContain('data-testid="loader"')
    expect(html).not.toContain("research-section")
  })

  it("loads the research section in the browser, keyed by section", async () => {
    const view = mount(<ResearchSettingsTab section="models" />)
    await flush()
    expect(view.container.querySelector('[data-testid="research-section"]')?.textContent).toBe("models")
    view.rerender(<ResearchSettingsTab section="search" />)
    await flush()
    expect(view.container.querySelector('[data-testid="research-section"]')?.textContent).toBe("search")
  })
})
