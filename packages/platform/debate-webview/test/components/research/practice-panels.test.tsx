/** @vitest-environment jsdom */
/**
 * @fileoverview Teamwork's Practice tab: section data, old Practice-stage
 * links, and the panels the tab mounts.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test"

const mocks = vi.hoisted(() => ({ search: new URLSearchParams() }))

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))
vi.mock("next/navigation", () => ({ usePathname: () => "/research", useSearchParams: () => mocks.search }))
vi.mock("@debate-ai/practice-rounds", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@debate-ai/practice-rounds")>()),
  ...(await import("../../helpers/cov-app-panel-stubs")).stubModule([
    "AiVersusRoundPanel",
    "JudgeDecisionPanel",
    "PracticePartnersPanel",
    "PracticeRoundSimulatorPanel",
    "WordCountRoundsPanel",
  ]),
}))
vi.mock("@debate-ai/community", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@debate-ai/community")>()),
  ...(await import("../../helpers/cov-app-panel-stubs")).stubModule(["NewsStreamPanel"]),
}))
vi.mock("@debate-ai/team-collaboration", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@debate-ai/team-collaboration")>()),
  ...(await import("../../helpers/cov-app-panel-stubs")).stubModule(["GroupLessonsPanel"]),
}))

import { ResearchHub } from "../../../src/components/research/ResearchHub"
import {
  isLegacyPracticeStageLink,
  preferredPracticeSection,
} from "../../../src/components/research/practice-preferred-section"
import { GROUP_PRACTICE, PRACTICE_SECTIONS, isPracticeSectionId } from "../../../src/components/research/practice-sections"
import { practiceHref } from "../../../src/components/research/practice-section-ids"
import { panelAnchor } from "../../../src/components/hubs/hub-sections"
import { cleanup, installDomShims, mount } from "../../helpers/dom"

const stubs = () => [...document.querySelectorAll("[data-stub]")].map((el) => el.getAttribute("data-stub"))
const q = (query: string) => new URLSearchParams(query)

beforeAll(() => installDomShims())
beforeEach(() => {
  localStorage.clear()
  mocks.search = new URLSearchParams()
  window.history.replaceState({}, "", "/research")
})
afterEach(() => cleanup())

describe("Teamwork Practice sections", () => {
  it("lists Practice as its own group with the former Practice-stage panels", () => {
    expect(GROUP_PRACTICE).toBe("Practice")
    expect(PRACTICE_SECTIONS.map((section) => [section.id, section.label, section.group])).toEqual([
      ["practice", "Practice", "Practice"],
    ])
    expect(PRACTICE_SECTIONS[0].panels.map((item) => item.anchor)).toEqual([
      "panel-group-lessons",
      "panel-practice-partners",
      "panel-practice-round-simulator",
      "panel-practice-vs-ai",
      "panel-word-count-speeches",
      "panel-ai-judge-decision",
      "panel-forums",
    ])
    expect(PRACTICE_SECTIONS[0].panels.map((item) => item.label)).toEqual([
      "Group Lessons",
      "Practice Partners",
      "Practice Round Simulator",
      "Practice vs AI",
      "Word-Count Speeches",
      "AI Judge Decision",
      "Forums",
    ])
    for (const item of PRACTICE_SECTIONS[0].panels) {
      expect(item.anchor).toBe(panelAnchor(item.label))
    }
    expect(practiceHref()).toBe("/research?section=practice")
    expect(isPracticeSectionId("practice")).toBe(true)
    expect(isPracticeSectionId("workspace")).toBe(false)
  })

  it("opens Practice for the new tab and for old Coach Workspace Practice-stage links", () => {
    expect(preferredPracticeSection(q("section=practice"))).toBe("practice")
    expect(preferredPracticeSection(q("section=workspace&stage=practice"))).toBe("practice")
    expect(preferredPracticeSection(q("stage=practice"))).toBe("practice")
    expect(preferredPracticeSection(q("section=ai-coach&stage=practice"))).toBeUndefined()
    expect(preferredPracticeSection(q("section=workspace"))).toBeUndefined()
    expect(isLegacyPracticeStageLink(q("section=workspace&stage=practice"))).toBe(true)
    expect(isLegacyPracticeStageLink(q("section=practice"))).toBe(false)
  })
})

describe("ResearchHub Practice tab", () => {
  it("mounts the Practice panels and their hash anchors", () => {
    mocks.search = new URLSearchParams({ section: "practice" })
    window.history.replaceState({}, "", "/research?section=practice")
    mount(<ResearchHub />)
    expect(stubs()).toEqual([
      "GroupLessonsPanel",
      "PracticePartnersPanel",
      "PracticeRoundSimulatorPanel",
      "AiVersusRoundPanel",
      "WordCountRoundsPanel",
      "JudgeDecisionPanel",
      "NewsStreamPanel",
    ])
    for (const anchor of PRACTICE_SECTIONS[0].panels.map((item) => item.anchor)) {
      expect(document.getElementById(anchor), anchor).not.toBeNull()
    }
    expect(document.querySelector('[data-teamwork-section="practice"]')?.getAttribute("aria-current")).toBe("page")
    expect(document.querySelector('[data-teamwork-group="Practice"]')).not.toBeNull()
    // HubSectionPanel spaces its children with gap-4; the Practice column is
    // one child, so it has to carry the same gap between the stacked panels.
    expect(document.getElementById("panel-practice-partners")?.parentElement?.className).toContain("gap-4")
  })

  it("opens Practice from an old Coach Workspace Practice-stage link", () => {
    mocks.search = new URLSearchParams({ section: "workspace", stage: "practice" })
    window.history.replaceState({}, "", "/research?section=workspace&stage=practice#panel-practice-vs-ai")
    const scrolled: string[] = []
    const original = HTMLElement.prototype.scrollIntoView
    HTMLElement.prototype.scrollIntoView = function scrollIntoView() {
      scrolled.push(this.id)
    }
    const OriginalResizeObserver = globalThis.ResizeObserver
    let resizePracticeColumn: (() => void) | undefined
    globalThis.ResizeObserver = class {
      constructor(private readonly callback: ResizeObserverCallback) {}
      observe(target: Element) {
        if (!target.querySelector("#panel-practice-vs-ai")) return
        resizePracticeColumn = () => this.callback([], this as unknown as ResizeObserver)
      }
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver
    try {
      mount(<ResearchHub />)
      expect(stubs()).toContain("AiVersusRoundPanel")
      expect(stubs()).not.toContain("ArgumentTreePanel")
      expect(document.getElementById("panel-practice-vs-ai")).not.toBeNull()
      expect(document.querySelector('[data-teamwork-section="practice"]')?.getAttribute("aria-current")).toBe("page")
      expect(window.location.search).toBe("?section=practice")
      expect(window.location.hash).toBe("#panel-practice-vs-ai")
      expect(scrolled).toContain("panel-practice-vs-ai")
      // Panels above the hash target keep growing after the first paint.
      // A later resize of the Practice column scrolls to the hash again.
      scrolled.length = 0
      resizePracticeColumn?.()
      expect(scrolled).toContain("panel-practice-vs-ai")
    } finally {
      HTMLElement.prototype.scrollIntoView = original
      globalThis.ResizeObserver = OriginalResizeObserver
    }
  })

  it("does not mount Practice panels on the Coach Workspace tab", () => {
    mocks.search = new URLSearchParams({ section: "workspace" })
    window.history.replaceState({}, "", "/research?section=workspace")
    mount(<ResearchHub />)
    expect(stubs()).not.toContain("PracticePartnersPanel")
    expect(document.getElementById("panel-practice-partners")).toBeNull()
  })
})
