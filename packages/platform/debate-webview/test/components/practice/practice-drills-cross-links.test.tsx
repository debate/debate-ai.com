/** @vitest-environment jsdom */
/**
 * @fileoverview The Practice Drills tab of `/practice/debates` shows the
 * **Other round tools** row without its own entry, and every link in that row
 * opens a real page rather than a redirect-only address.
 */
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, describe, expect, it, vi } from "vite-plus/test"
import { FLOW_TOOL_LINKS } from "@debate-ai/round/src/round/flow-tool-links"

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams("section=drills") }))
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))
vi.mock("@debate-ai/practice-rounds", async () => {
  const { RoundToolsCrossLinks } = await import("@debate-ai/practice-rounds/src/layout/RoundToolsCrossLinks")
  const stub = () => null
  return {
    AiVersusRoundPanel: stub,
    JudgeDecisionPanel: stub,
    PracticeRoundSimulatorPanel: stub,
    WordCountRoundsPanel: stub,
    RoundToolsCrossLinks,
    ChallengesPanel: stub,
    DrillSetsPanel: stub,
    JudgePoolPanel: stub,
    PracticePartnersPanel: stub,
    RebuttalPlaylistsPanel: stub,
    RebuttalRedosPanel: stub,
    TopicSignupsPanel: stub,
  }
})
vi.mock("@debate-ai/community", () => ({ NewsStreamPanel: () => null }))
vi.mock("@debate-ai/team-collaboration", () => ({ GroupLessonsPanel: () => null }))
vi.mock("@debate-ai/videos", () => ({
  TopicsExperience: () => null,
}))

import { PracticeDebates } from "../../../src/components/practice/PracticeDebates"

let root: Root | null = null
let host: HTMLDivElement | null = null

afterEach(() => {
  act(() => root?.unmount())
  host?.remove()
  root = null
  host = null
})

async function renderDrillsTab(): Promise<HTMLElement> {
  host = document.createElement("div")
  document.body.appendChild(host)
  root = createRoot(host)
  await act(async () => root!.render(<PracticeDebates initialSection="drills" />))
  return host.querySelector('nav[aria-label="Other round tools"]') as HTMLElement
}

describe("Practice Drills tab — Other round tools", () => {
  it("hides Practice Drills' own entry and lists the other round tools", async () => {
    const nav = await renderDrillsTab()
    expect(nav).not.toBeNull()
    const labels = Array.from(nav.querySelectorAll("a")).map((a) => a.textContent)
    expect(labels).not.toContain("Practice Drills")
    expect(labels).toEqual(FLOW_TOOL_LINKS.filter((l) => l.label !== "Practice Drills").map((l) => l.label))
  })

  it("never links to the /practice/drills redirect", async () => {
    const nav = await renderDrillsTab()
    const hrefs = Array.from(nav.querySelectorAll("a")).map((a) => a.getAttribute("href") ?? "")
    expect(hrefs.length).toBeGreaterThan(0)
    expect(hrefs.some((href) => href.split(/[?#]/)[0] === "/practice/drills")).toBe(false)
  })
})
