/** @vitest-environment jsdom */
/**
 * @fileoverview Practice section under the Practice sidebar (`/practice/debates`):
 * section data, mounted panels + hash anchors, hash-scroll on resize, and
 * legacy `/research` Practice-link redirects.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test"

const mocks = vi.hoisted(() => ({
  search: new URLSearchParams(),
  replace: vi.fn(),
}))

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))
vi.mock("next/navigation", () => ({
  usePathname: () => "/research",
  useSearchParams: () => mocks.search,
  useRouter: () => ({ replace: mocks.replace }),
}))
vi.mock("@debate-ai/practice-rounds", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@debate-ai/practice-rounds")>()),
  ...(await import("../../helpers/cov-app-panel-stubs")).stubModule([
    "AiVersusRoundPanel",
    "ChallengesPanel",
    "DrillSetsPanel",
    "JudgeDecisionPanel",
    "JudgePoolPanel",
    "PracticePartnersPanel",
    "PracticeRoundSimulatorPanel",
    "RebuttalPlaylistsPanel",
    "RebuttalRedosPanel",
    "RoundToolsCrossLinks",
    "TopicSignupsPanel",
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
vi.mock("@debate-ai/videos", () => ({
  TopicsExperience: () => <div data-stub="TopicsExperience" />,
}))

import { PracticeDebates } from "../../../src/components/practice/PracticeDebates"
import { GROUP_PRACTICE, PRACTICE_SECTIONS, isPracticeSectionId } from "../../../src/components/practice/practice-sections"
import { practiceDebatesHref } from "../../../src/components/practice/practice-debates-sections"
import { ResearchHub } from "../../../src/components/research/ResearchHub"
import {
  isLegacyPracticeStageLink,
  legacyPracticeRedirectHref,
  preferredPracticeSection,
} from "../../../src/components/research/practice-preferred-section"
import { panelAnchor } from "../../../src/components/hubs/hub-sections"
import { cleanup, installDomShims, mount } from "../../helpers/dom"

const stubs = () => [...document.querySelectorAll("[data-stub]")].map((el) => el.getAttribute("data-stub"))
const q = (query: string) => new URLSearchParams(query)

beforeAll(() => installDomShims())
beforeEach(() => {
  localStorage.clear()
  mocks.search = new URLSearchParams()
  mocks.replace.mockClear()
  window.history.replaceState({}, "", "/practice/debates")
})
afterEach(() => cleanup())

describe("Practice section metadata and legacy Teamwork link detection", () => {
  it("lists Practice as its own group with all practice panels and anchors", () => {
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
    expect(practiceDebatesHref("practice")).toBe("/practice/debates?section=practice")
    expect(practiceDebatesHref("challenges")).toBe("/practice/debates?section=challenges")
    expect(isPracticeSectionId("practice")).toBe(true)
    expect(isPracticeSectionId("workspace")).toBe(false)
  })

  it("detects legacy Teamwork Practice and Coach Workspace Practice-stage links", () => {
    expect(preferredPracticeSection(q("section=practice"))).toBe("practice")
    expect(preferredPracticeSection(q("section=workspace&stage=practice"))).toBe("practice")
    expect(preferredPracticeSection(q("stage=practice"))).toBe("practice")
    expect(preferredPracticeSection(q("section=ai-coach&stage=practice"))).toBeUndefined()
    expect(preferredPracticeSection(q("section=workspace"))).toBeUndefined()
    expect(isLegacyPracticeStageLink(q("section=workspace&stage=practice"))).toBe(true)
    expect(isLegacyPracticeStageLink(q("section=practice"))).toBe(false)
    expect(legacyPracticeRedirectHref(q("section=practice&versusRound=r-1"), "#panel-practice-vs-ai")).toBe(
      "/practice/debates?section=practice&versusRound=r-1#panel-practice-vs-ai",
    )
    expect(legacyPracticeRedirectHref(q("section=workspace&stage=practice"), "#panel-practice-vs-ai")).toBe(
      "/practice/debates?section=practice#panel-practice-vs-ai",
    )
    expect(legacyPracticeRedirectHref(q("section=workspace"))).toBeNull()
  })
})

describe("PracticeDebates Practice section", () => {
  it("mounts the Practice panels and their hash anchors on /practice/debates?section=practice", () => {
    mocks.search = new URLSearchParams({ section: "practice" })
    window.history.replaceState({}, "", "/practice/debates?section=practice")
    mount(<PracticeDebates />)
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
    expect(document.querySelector('[data-practice-section="practice"]')?.getAttribute("aria-current")).toBe("page")
    expect(document.querySelector('[data-practice-group="Practice"]')).not.toBeNull()
    // HubSectionPanel spaces its children with gap-4; the Practice column is
    // one child, so it has to carry the same gap between the stacked panels.
    expect(document.getElementById("panel-practice-partners")?.parentElement?.className).toContain("gap-4")
  })

  it("scrolls to a panel hash and re-scrolls as panels settle in height", () => {
    mocks.search = new URLSearchParams({ section: "practice" })
    window.history.replaceState({}, "", "/practice/debates?section=practice#panel-practice-vs-ai")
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
      mount(<PracticeDebates />)
      expect(stubs()).toContain("AiVersusRoundPanel")
      expect(document.getElementById("panel-practice-vs-ai")).not.toBeNull()
      expect(scrolled).toContain("panel-practice-vs-ai")
      scrolled.length = 0
      resizePracticeColumn?.()
      expect(scrolled).toContain("panel-practice-vs-ai")
    } finally {
      HTMLElement.prototype.scrollIntoView = original
      globalThis.ResizeObserver = OriginalResizeObserver
    }
  })
})

describe("ResearchHub no longer hosts Practice", () => {
  it("redirects legacy /research?section=practice links to the Practice sidebar", () => {
    mocks.search = new URLSearchParams({ section: "practice", versusRound: "r-1" })
    window.history.replaceState({}, "", "/research?section=practice&versusRound=r-1#panel-practice-vs-ai")
    mount(<ResearchHub />)
    expect(mocks.replace).toHaveBeenCalledWith(
      "/practice/debates?section=practice&versusRound=r-1#panel-practice-vs-ai",
    )
    expect(document.querySelector('[data-teamwork-group="Practice"]')).toBeNull()
    expect(document.getElementById("panel-practice-partners")).toBeNull()
  })

  it("redirects legacy Coach Workspace Practice-stage links to the Practice sidebar", () => {
    mocks.search = new URLSearchParams({ section: "workspace", stage: "practice" })
    window.history.replaceState({}, "", "/research?section=workspace&stage=practice#panel-practice-vs-ai")
    mount(<ResearchHub />)
    expect(mocks.replace).toHaveBeenCalledWith("/practice/debates?section=practice#panel-practice-vs-ai")
  })

  it("does not mount Practice panels on Teamwork or list Practice in Teamwork's sidebar", () => {
    mocks.search = new URLSearchParams({ section: "workspace" })
    window.history.replaceState({}, "", "/research?section=workspace")
    mount(<ResearchHub />)
    expect(mocks.replace).not.toHaveBeenCalled()
    expect(stubs()).not.toContain("PracticePartnersPanel")
    expect(document.getElementById("panel-practice-partners")).toBeNull()
    expect(document.querySelector('[data-teamwork-group="Practice"]')).toBeNull()
  })
})
