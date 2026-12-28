/** @vitest-environment jsdom */
/**
 * @fileoverview Practice sidebar lists Practice first, then Practice Debates
 * including Topics (`?section=statistics`) and Topic Sign-ups (`?section=topics`).
 */
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, describe, expect, it, vi } from "vite-plus/test"

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }))
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))
vi.mock("@debate-ai/practice-rounds", () => {
  const stub = () => null
  return {
    AiVersusRoundPanel: stub,
    JudgeDecisionPanel: stub,
    PracticeRoundSimulatorPanel: stub,
    WordCountRoundsPanel: stub,
    RoundToolsCrossLinks: stub,
    ChallengesPanel: stub,
    DrillSetsPanel: stub,
    JudgePoolPanel: stub,
    PracticePartnersPanel: stub,
    RebuttalPlaylistsPanel: stub,
    RebuttalRedosPanel: stub,
    TopicSignupsPanel: () => <i data-topic-signups />,
  }
})
vi.mock("@debate-ai/community", () => ({
  NewsStreamPanel: () => null,
}))
vi.mock("@debate-ai/team-collaboration", () => ({
  GroupLessonsPanel: () => null,
}))
vi.mock("@debate-ai/videos", () => ({
  TopicsExperience: () => <i data-topics-experience>Topics catalog</i>,
}))

import { PracticeDebates, PRACTICE_DEBATES_SECTIONS } from "../../../src/components/practice/PracticeDebates"

let root: Root | null = null
let host: HTMLDivElement | null = null

afterEach(() => {
  act(() => root?.unmount())
  host?.remove()
  root = null
  host = null
})

async function renderPractice(initialSection?: "statistics" | "topics"): Promise<HTMLElement> {
  host = document.createElement("div")
  document.body.appendChild(host)
  root = createRoot(host)
  await act(async () => root!.render(<PracticeDebates initialSection={initialSection} />))
  return host
}

describe("Practice Debates Topics tab", () => {
  it("lists Practice first, then Practice Debates ending with Topics", () => {
    expect(PRACTICE_DEBATES_SECTIONS.map((section) => [section.id, section.label])).toEqual([
      ["practice", "Practice"],
      ["challenges", "Online Challenges"],
      ["drills", "Practice Drills"],
      ["partners", "Practice Partners"],
      ["topics", "Topic Sign-ups"],
      ["judges", "Judge Sign-ups"],
      ["statistics", "Topics"],
    ])
    expect(PRACTICE_DEBATES_SECTIONS.find((section) => section.id === "statistics")?.panels[0]?.href).toBe(
      "/topics",
    )
  })

  it("opens the Topics catalog on the Topics section", async () => {
    const page = await renderPractice("statistics")
    expect(page.querySelector("[data-topics-experience]")).not.toBeNull()
    expect(page.querySelector("[data-topic-signups]")).toBeNull()
    const selected = page.querySelector('[data-practice-section="statistics"][aria-current="page"]')
    expect(selected?.textContent).toContain("Topics")
  })

  it("keeps Topic Sign-ups on ?section=topics", async () => {
    const page = await renderPractice("topics")
    expect(page.querySelector("[data-topic-signups]")).not.toBeNull()
    expect(page.querySelector("[data-topics-experience]")).toBeNull()
  })
})
