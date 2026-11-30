// @vitest-environment jsdom
/**
 * @fileoverview Small presentational round-room widgets: remote timers and
 * shared speech-doc headings, the mobile flow header, the collapsible
 * primitives and the open-tabs sidebar group. Rendered for real in jsdom; only
 * the account-sync mount hooks of the tabs group are stubbed.
 */

import { afterEach, describe, expect, it, vi } from "vitest"
import { createElement } from "react"

vi.mock("../src/state/useRestoreAccountBaselines", () => ({ useRestoreAccountBaselines: vi.fn() }))
const autoSave = vi.fn()
vi.mock("../src/state/useFlowAutoSave", () => ({ useFlowAutoSave: (...a: unknown[]) => autoSave(...a) }))

import { RemoteTimerDisplay } from "../src/layout/RemoteTimerDisplay"
import { RemoteSpeechDocHeadings } from "../src/layout/RemoteSpeechDocHeadings"
import { FlowPageHeader } from "../src/layout/FlowPageHeader"
import { OpenTabsGroup } from "../src/layout/OpenTabsGroup"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "../src/ui/primitives/collapsible"
import type { Flow } from "../src/types/flow"
import { bodyText, buttonByText, cleanup, click, mount, run } from "./dom-helpers"

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  autoSave.mockClear()
})

const timer = (peerId: string, speechName: string, stateName: string, time: number, resetTime: number) =>
  ({
    peerId,
    peerName: `Peer ${peerId}`,
    timerState: { speechName, time, resetTime, state: { name: stateName } },
  }) as never

describe("RemoteTimerDisplay", () => {
  it("shows an empty state when no timer matches the current speech", async () => {
    const m = await mount(
      createElement(RemoteTimerDisplay, { timers: [timer("a", "1AC", "running", 1000, 2000)], currentSpeechName: "2AC" }),
    )
    expect(m.container.textContent).toContain("No remote timers for this speech")
  })

  it("filters to the current speech and formats minutes and seconds", async () => {
    const m = await mount(
      createElement(RemoteTimerDisplay, {
        currentSpeechName: "1AC",
        timers: [timer("a", "1AC", "running", 61_500, 480_000), timer("b", "2AC", "done", 0, 300_000)],
      }),
    )
    const text = m.container.textContent!
    expect(text).toContain("Peer a")
    expect(text).not.toContain("Peer b")
    expect(text).toContain("1:02 / 8:00")
    expect(text).toContain("running")
  })

  it("shows every timer with state colouring when showAll, clamping negative time to zero", async () => {
    const m = await mount(
      createElement(RemoteTimerDisplay, {
        showAll: true,
        timers: [timer("a", "1AC", "running", 5000, 10_000), timer("b", "2AC", "done", -4000, 300_000), timer("c", "1NC", "paused", 0, 0)],
      }),
    )
    const text = m.container.textContent!
    expect(text).toContain("Peer a")
    expect(text).toContain("Peer b")
    expect(text).toContain("Peer c")
    expect(text).toContain("0:00 / 5:00")
    expect(m.container.querySelector(".text-green-600")?.textContent).toContain("0:05")
    expect(m.container.querySelector(".text-red-600")?.textContent).toContain("0:00 / 5:00")
  })
})

const heads = (peerId: string, texts: Array<[number, string]>) =>
  ({
    peerId,
    peerName: `Peer ${peerId}`,
    speechName: "1AC",
    timestamp: 1,
    headings: texts.map(([level, text]) => ({ level, text })),
  }) as never

describe("RemoteSpeechDocHeadings", () => {
  it("shows an empty state", async () => {
    const m = await mount(createElement(RemoteSpeechDocHeadings, { headings: [] }))
    expect(m.container.textContent).toContain("No speech document headings shared yet")
  })

  it("groups by peer, de-duplicates headings and collapses beyond the limit", async () => {
    const onHeadingClick = vi.fn()
    const first = heads("a", [[1, "Overview"], [2, "Plan"], [2, "Plan"], [3, "Solvency"]])
    const m = await mount(
      createElement(RemoteSpeechDocHeadings, {
        headings: [first, heads("a", [[2, "Advantage"]]), heads("b", [[1, "Other"]])],
        maxHeadingsPerParticipant: 2,
        onHeadingClick,
      }),
    )
    const text = m.container.textContent!
    expect(text).toContain("Peer a")
    expect(text).toContain("Peer b")
    expect(text.match(/Plan/g)).toHaveLength(1)
    expect(text).not.toContain("Solvency")
    expect(text).toContain("+2 more headings")
    await click(buttonByText("Overview", m.container))
    expect(onHeadingClick).toHaveBeenCalledWith(first, "Overview")
  })

  it("uses the singular for exactly one hidden heading and tolerates a missing click handler", async () => {
    const m = await mount(
      createElement(RemoteSpeechDocHeadings, {
        headings: [heads("a", [[1, "One"], [2, "Two"]])],
        maxHeadingsPerParticipant: 1,
      }),
    )
    expect(m.container.textContent).toContain("+1 more heading")
    expect(m.container.textContent).not.toContain("+1 more headings")
    await click(buttonByText("One", m.container))
    expect(m.container.textContent).toContain("#")
  })
})

describe("FlowPageHeader", () => {
  const flow = { id: 1, content: "My Flow" } as unknown as Flow
  const handlers = () => ({ onMenuClick: vi.fn(), onNavigatePrev: vi.fn(), onNavigateNext: vi.fn() })

  it("falls back to a default title and hides navigation without a flow", async () => {
    const m = await mount(createElement(FlowPageHeader, { currentFlow: null, splitMode: false, ...handlers() }))
    expect(m.container.querySelector("h1")?.textContent).toBe("Debate Flow")
    expect(m.container.querySelector('[aria-label="Previous column"]')).toBeNull()
  })

  it("wires the menu and column navigation buttons", async () => {
    const h = handlers()
    const m = await mount(createElement(FlowPageHeader, { currentFlow: flow, splitMode: false, ...h }))
    expect(m.container.querySelector("h1")?.textContent).toBe("My Flow")
    await click(m.container.querySelector('[aria-label="Previous column"]'))
    await click(m.container.querySelector('[aria-label="Next column"]'))
    await click(m.container.querySelector("button"))
    expect(h.onNavigatePrev).toHaveBeenCalledTimes(1)
    expect(h.onNavigateNext).toHaveBeenCalledTimes(1)
    expect(h.onMenuClick).toHaveBeenCalledTimes(1)
  })

  it("hides the column navigation in split mode", async () => {
    const m = await mount(createElement(FlowPageHeader, { currentFlow: flow, splitMode: true, ...handlers() }))
    expect(m.container.querySelector('[aria-label="Next column"]')).toBeNull()
  })

  it("ticks the active timer down and stops at zero", async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"))
    const startTime = Date.now()
    const m = await mount(
      createElement(FlowPageHeader, {
        currentFlow: flow,
        splitMode: false,
        activeTimer: { label: "1AC", totalTime: 125_000, startTime },
        ...handlers(),
      }),
    )
    expect(m.container.textContent).toContain("2:05")
    await run(() => vi.advanceTimersByTime(65_000))
    expect(m.container.textContent).toContain("1:00")
    await run(() => vi.advanceTimersByTime(200_000))
    expect(m.container.textContent).toContain("0:00")
    expect(m.container.textContent).toContain("1AC")
  })
})

describe("Collapsible primitives", () => {
  it("renders children inside a bordered wrapper and merges the class name", async () => {
    const m = await mount(createElement(Collapsible, { className: "extra" }, createElement("span", null, "inside")))
    const div = m.container.firstElementChild as HTMLElement
    expect(div.className).toContain("border")
    expect(div.className).toContain("extra")
    expect(div.textContent).toBe("inside")
  })

  it("toggles the trigger's aria-expanded on click", async () => {
    const m = await mount(createElement(CollapsibleTrigger, null, "Toggle"))
    const btn = m.container.querySelector("button")!
    expect(btn.getAttribute("aria-expanded")).toBe("false")
    await click(btn)
    expect(btn.getAttribute("aria-expanded")).toBe("true")
    await click(btn)
    expect(btn.getAttribute("aria-expanded")).toBe("false")
  })

  it("renders content only when force-mounted", async () => {
    const hidden = await mount(createElement(CollapsibleContent, null, "body"))
    expect(hidden.container.textContent).toBe("")
    const shown = await mount(createElement(CollapsibleContent, { forceMount: true, className: "c" }, "body"))
    expect(shown.container.textContent).toBe("body")
    expect((shown.container.firstElementChild as HTMLElement).className).toContain("c")
  })
})

describe("OpenTabsGroup", () => {
  const mk = (id: number, index: number, content: string, archived = false) =>
    ({ id, index, content, archived, children: [], columns: [] }) as unknown as Flow

  const baseProps = () => ({
    selected: 1,
    onSelectFlow: vi.fn(),
    onAddFlow: vi.fn(),
    onRenameFlow: vi.fn(),
    onArchiveFlow: vi.fn(),
    onDeleteFlow: vi.fn(),
    ebbActive: false,
    onSelectEbb: vi.fn(),
  })

  it("lists the ebb entry then active flows by index, with archived flows last (newest first)", async () => {
    const flows = [mk(1, 2, "Gamma"), mk(2, 0, "Alpha", true), mk(3, 1, "Beta"), mk(4, 3, "Omega", true)]
    const m = await mount(createElement(OpenTabsGroup, { flows, ...baseProps() }))
    const text = m.container.textContent!
    expect(text.indexOf("ebb Flow")).toBeLessThan(text.indexOf("Beta"))
    expect(text.indexOf("Beta")).toBeLessThan(text.indexOf("Gamma"))
    expect(text.indexOf("Gamma")).toBeLessThan(text.indexOf("Omega"))
    expect(text.indexOf("Omega")).toBeLessThan(text.indexOf("Alpha"))
    expect(autoSave).toHaveBeenCalledWith(flows)
  })

  it("selects ebb, adds a flow and collapses the group", async () => {
    const props = baseProps()
    const m = await mount(createElement(OpenTabsGroup, { flows: [mk(1, 0, "Alpha")], ...props }))
    await click(Array.from(m.container.querySelectorAll("div")).find((d) => d.textContent === "ebb Flow"))
    expect(props.onSelectEbb).toHaveBeenCalledTimes(1)
    await click(buttonByText("Add Flow", m.container))
    expect(props.onAddFlow).toHaveBeenCalledTimes(1)

    const header = buttonByText("Open Tabs", m.container)!
    expect(header.getAttribute("aria-expanded")).toBe("true")
    await click(header)
    expect(header.getAttribute("aria-expanded")).toBe("false")
    expect(bodyText()).not.toContain("Alpha")
    expect(bodyText()).not.toContain("Add Flow")
  })
})
