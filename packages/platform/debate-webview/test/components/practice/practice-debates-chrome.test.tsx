/** @vitest-environment jsdom */
/**
 * @fileoverview Practice Debates chrome: Online Challenges, Practice Drills,
 * Practice Partners, Topic Sign-ups and Judge Sign-ups skip the section intro
 * card. Topics still shows it. The page itself drops Back / Download / Docs /
 * star so the tab strip and the active board are first.
 */
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { renderToStaticMarkup } from "react-dom/server"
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
  const stub = (name: string) => () => <i data-panel={name} />
  return {
    RoundToolsCrossLinks: stub("cross-links"),
    ChallengesPanel: stub("challenges"),
    DrillSetsPanel: stub("drills"),
    JudgePoolPanel: stub("judges"),
    PracticePartnersPanel: stub("partners"),
    RebuttalPlaylistsPanel: stub("playlists"),
    RebuttalRedosPanel: stub("redos"),
    TopicSignupsPanel: stub("topic-signups"),
  }
})
vi.mock("@debate-ai/videos", () => ({
  TopicsExperience: () => <i data-panel="topics-catalog">Topics catalog</i>,
}))
vi.mock("../../../src/components/tools/favorites/RecordToolVisit", () => ({
  RecordToolVisit: () => null,
}))

import { PracticeDebates, PRACTICE_DEBATES_SECTIONS } from "../../../src/components/practice/PracticeDebates"
import { PracticeDebatesPage } from "../../../src/routes/practice-debates/page"
import type { PracticeDebatesSectionId } from "../../../src/components/practice/practice-debates-sections"

const INTRO_SKIPPED: readonly PracticeDebatesSectionId[] = [
  "challenges",
  "drills",
  "partners",
  "topics",
  "judges",
]

let root: Root | null = null
let host: HTMLDivElement | null = null

afterEach(() => {
  act(() => root?.unmount())
  host?.remove()
  root = null
  host = null
})

async function renderDebates(initialSection: PracticeDebatesSectionId): Promise<HTMLElement> {
  host = document.createElement("div")
  document.body.appendChild(host)
  root = createRoot(host)
  await act(async () => root!.render(<PracticeDebates initialSection={initialSection} />))
  return host
}

describe("Practice Debates section chrome", () => {
  it.each(INTRO_SKIPPED)("skips the %s intro card and still mounts the board", async (id) => {
    const page = await renderDebates(id)
    const section = PRACTICE_DEBATES_SECTIONS.find((entry) => entry.id === id)!
    expect(page.querySelector(`nav[aria-label="Panels in ${section.label}"]`)).toBeNull()
    expect(page.textContent).not.toContain(section.description)
    expect(page.querySelector('[role="tablist"]')).not.toBeNull()
    expect(page.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toContain(section.label)
    expect(page.querySelector("[data-panel]")).not.toBeNull()
  })

  it("keeps the Topics intro card above the catalog", async () => {
    const page = await renderDebates("statistics")
    const topics = PRACTICE_DEBATES_SECTIONS.find((entry) => entry.id === "statistics")!
    expect(page.querySelector('nav[aria-label="Panels in Topics"]')).not.toBeNull()
    expect(page.textContent).toContain(topics.description)
    expect(page.querySelector("[data-panel='topics-catalog']")).not.toBeNull()
  })
})

describe("Practice Debates page chrome", () => {
  it("drops Back, Download, Docs and the favorite star", () => {
    const html = renderToStaticMarkup(<PracticeDebatesPage />)
    expect(html).not.toContain("practice vs AI")
    expect(html).not.toContain("Download")
    expect(html).not.toContain('aria-label="Docs"')
    expect(html).not.toContain("to favorites")
    expect(html).toContain('aria-label="Practice debates"')
    expect(html).toContain("Online Challenges")
  })
})
