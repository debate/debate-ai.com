// @vitest-environment jsdom
/**
 * @fileoverview `FlowPageSidebar`: which sections render for which round and
 * visibility settings, how the toolbar buttons call back, and the mobile menu
 * closing after tab selection. Each child panel is a probe that records its
 * props; `selectSidebarRound` is real.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createElement } from "react"

const probes = vi.hoisted(() => ({ props: {} as Record<string, any> }))
const probe = vi.hoisted(() => (name: string) => (props: any) => {
  probes.props[name] = props
  return createElement("div", { "data-probe": name }, name)
})
const sections = vi.hoisted(() => ({ value: { speeches: true, timer: true, cameras: true, shared: true, tabs: true, files: true } as any }))

vi.mock("../src/hooks/useSidebarSections", () => ({
  useSidebarSections: () => ({ sections: sections.value, setSection: vi.fn(), resetSections: vi.fn() }),
}))
vi.mock("../src/layout/EbbFlowToolsMenu", () => ({ EbbFlowToolsMenu: probe("ebb-tools") }))
vi.mock("../src/layout/FlowToolsMenu", () => ({ FlowToolsMenu: probe("flow-tools") }))
vi.mock("../src/layout/LiveRoundGroup", () => ({ LiveRoundGroup: probe("live-round") }))
vi.mock("../src/webcam/WebcamRoomPanel", () => ({ WebcamRoomPanel: probe("webcam") }))
vi.mock("../src/layout/RoundTimerPanel", () => ({ RoundTimerPanel: probe("round-timer") }))
vi.mock("../src/layout/OpenTabsGroup", () => ({ OpenTabsGroup: probe("open-tabs") }))
vi.mock("../src/layout/RemoteSpeechDocHeadings", () => ({ RemoteSpeechDocHeadings: probe("remote-headings") }))
vi.mock("../src/layout/RemoteTimerDisplay", () => ({ RemoteTimerDisplay: probe("remote-timers") }))
vi.mock("../src/layout/SidebarSectionsMenu", () => ({ SidebarSectionsMenu: probe("sections-menu") }))
vi.mock("../src/ui/primitives/tooltip", () => ({
  Tooltip: ({ children }: any) => createElement("div", null, children),
  TooltipTrigger: ({ children }: any) => children,
  TooltipContent: ({ children }: any) => createElement("span", null, children),
  TooltipProvider: ({ children }: any) => createElement("div", null, children),
}))
vi.mock("../src/ui/primitives/collapsible", () => ({
  Collapsible: ({ children }: any) => createElement("div", null, children),
  CollapsibleTrigger: ({ children }: any) => createElement("button", null, children),
  CollapsibleContent: ({ children }: any) => createElement("div", null, children),
}))

import { FlowPageSidebar } from "../src/layout/FlowPageSidebar"
import { cleanup, click, mount } from "./dom-helpers"

const timerState = {
  debateStyle: {},
  speechState: {},
  setSpeechState: vi.fn(),
  prepState: null,
  setPrepState: vi.fn(),
  prepSecondaryState: null,
  setPrepSecondaryState: vi.fn(),
  getSpeechTimerState: vi.fn(),
  setSpeechTimerState: vi.fn(),
}

function baseProps(over: Record<string, unknown> = {}) {
  return {
    flows: [],
    selected: 0,
    rounds: [
      { id: 1, status: "done" },
      { id: 2, status: "active" },
    ],
    currentFlow: { id: 10, roundId: 1 },
    isMobile: false,
    onSelectFlow: vi.fn(),
    onAddFlow: vi.fn(),
    onRenameFlow: vi.fn(),
    onArchiveFlow: vi.fn(),
    onDeleteFlow: vi.fn(),
    onOpenHistory: vi.fn(),
    onEditRound: vi.fn(),
    ebbActive: false,
    onSelectEbb: vi.fn(),
    onEbbToolAction: vi.fn(),
    timerState,
    selectedSpeech: "1AC",
    ...over,
  } as any
}

const present = (name: string) => document.querySelector(`[data-probe="${name}"]`) !== null

beforeEach(() => {
  probes.props = {}
  sections.value = { speeches: true, timer: true, cameras: true, shared: true, tabs: true, files: true }
})
afterEach(cleanup)

describe("FlowPageSidebar", () => {
  it("shows every section for the active flow's round and passes it the timers", async () => {
    await mount(createElement(FlowPageSidebar, baseProps()))
    for (const name of ["live-round", "round-timer", "webcam", "open-tabs", "sections-menu", "flow-tools", "ebb-tools"]) {
      expect(present(name), name).toBe(true)
    }
    expect(probes.props["live-round"].round.id).toBe(1)
    expect(probes.props["live-round"].isLive).toBe(false)
    expect(probes.props["live-round"].selectedSpeech).toBe("1AC")
    expect(probes.props["round-timer"].setPrepState).toBe(timerState.setPrepState)
    expect(probes.props["sections-menu"].currentSpeechName).toBe("1AC")
  })

  it("falls back to the live round, flagged live", async () => {
    await mount(createElement(FlowPageSidebar, baseProps({ currentFlow: null })))
    expect(probes.props["live-round"].round.id).toBe(2)
    expect(probes.props["live-round"].isLive).toBe(true)
  })

  it("omits the round-bound sections when there is no round", async () => {
    await mount(createElement(FlowPageSidebar, baseProps({ rounds: [], currentFlow: null })))
    expect(present("live-round")).toBe(false)
    expect(present("round-timer")).toBe(false)
    expect(present("webcam")).toBe(false)
    expect(present("open-tabs")).toBe(true)
  })

  it("hides each section its visibility setting turns off", async () => {
    sections.value = { speeches: false, timer: false, cameras: false, shared: false, tabs: false, files: false }
    await mount(
      createElement(
        FlowPageSidebar,
        baseProps({ receivedHeadings: [{ id: "h" }], remoteTimers: [{ id: "t" }] }),
      ),
    )
    for (const name of ["live-round", "round-timer", "webcam", "open-tabs", "remote-headings", "remote-timers"]) {
      expect(present(name), name).toBe(false)
    }
  })

  it("draws the host's personal files panel last, below Open tabs", async () => {
    const files = createElement("div", { "data-probe": "personal-files" }, "files")
    await mount(createElement(FlowPageSidebar, baseProps({ personalFilesPanel: files })))
    const all = Array.from(document.querySelectorAll("[data-probe]")).map((el) => el.getAttribute("data-probe"))
    expect(all[all.length - 1]).toBe("personal-files")
    expect(all.indexOf("open-tabs")).toBeLessThan(all.indexOf("personal-files"))
  })

  it("omits the personal files panel when its section is hidden or the host gives none", async () => {
    const files = createElement("div", { "data-probe": "personal-files" }, "files")
    sections.value = { ...sections.value, files: false }
    await mount(createElement(FlowPageSidebar, baseProps({ personalFilesPanel: files })))
    expect(present("personal-files")).toBe(false)
    cleanup()
    sections.value = { ...sections.value, files: true }
    await mount(createElement(FlowPageSidebar, baseProps()))
    expect(document.querySelector('[data-testid="sidebar-personal-files"]')).toBeNull()
  })

  it("shows shared headings and remote timers only when there are some", async () => {
    await mount(createElement(FlowPageSidebar, baseProps()))
    expect(present("remote-headings")).toBe(false)
    expect(present("remote-timers")).toBe(false)
    cleanup()
    await mount(createElement(FlowPageSidebar, baseProps({ receivedHeadings: [{ id: "h" }] })))
    expect(present("remote-headings")).toBe(true)
    expect(present("remote-timers")).toBe(false)
    expect(document.body.textContent).toContain("Shared Speech Doc Headings")
    cleanup()
    await mount(createElement(FlowPageSidebar, baseProps({ remoteTimers: [{ id: "t" }] })))
    expect(present("remote-timers")).toBe(true)
    expect(probes.props["remote-timers"].currentSpeechName).toBe("1AC")
    expect(document.body.textContent).toContain("Remote Timers")
  })

  it("wires the history and round-edit buttons, naming the round action", async () => {
    const p = baseProps()
    await mount(createElement(FlowPageSidebar, p))
    const [history, rounds] = Array.from(document.querySelectorAll("button"))
    await click(history)
    expect(p.onOpenHistory).toHaveBeenCalled()
    await click(rounds)
    expect(p.onEditRound).toHaveBeenCalledWith(1)
    expect(document.body.textContent).toContain("Edit Round")
    cleanup()
    const q = baseProps({ currentFlow: null })
    await mount(createElement(FlowPageSidebar, q))
    await click(document.querySelectorAll("button")[1])
    expect(q.onEditRound).toHaveBeenCalledWith(undefined)
    expect(document.body.textContent).toContain("New Round")
  })

  it("closes the mobile menu after picking a flow or the ebb tab, but only on mobile", async () => {
    const mobile = baseProps({ isMobile: true, onCloseMobileMenu: vi.fn() })
    await mount(createElement(FlowPageSidebar, mobile))
    probes.props["open-tabs"].onSelectFlow(2)
    expect(mobile.onSelectFlow).toHaveBeenCalledWith(2)
    probes.props["open-tabs"].onSelectEbb()
    expect(mobile.onSelectEbb).toHaveBeenCalled()
    expect(mobile.onCloseMobileMenu).toHaveBeenCalledTimes(2)
    cleanup()
    const desktop = baseProps({ onCloseMobileMenu: vi.fn() })
    await mount(createElement(FlowPageSidebar, desktop))
    probes.props["open-tabs"].onSelectFlow(0)
    probes.props["open-tabs"].onSelectEbb()
    expect(desktop.onCloseMobileMenu).not.toHaveBeenCalled()
    cleanup()
    const noClose = baseProps({ isMobile: true })
    await mount(createElement(FlowPageSidebar, noClose))
    probes.props["open-tabs"].onSelectFlow(0)
    expect(noClose.onSelectFlow).toHaveBeenCalledWith(0)
  })
})
