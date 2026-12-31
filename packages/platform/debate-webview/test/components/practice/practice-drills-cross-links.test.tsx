/** @vitest-environment jsdom */
/**
 * @fileoverview The Practice Drills tab of `/practice/debates` keeps Rebuttal
 * Redos, Rebuttal Playlists, and Practice Drills, without an "Other round
 * tools" cross-link row.
 */
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, describe, expect, it, vi } from "vite-plus/test"

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams("section=drills") }))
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
    ChallengesPanel: stub,
    DrillSetsPanel: () => <section data-testid="practice-drills-panel" />,
    JudgePoolPanel: stub,
    PracticePartnersPanel: stub,
    RebuttalPlaylistsPanel: () => <section data-testid="rebuttal-playlists-panel" />,
    RebuttalRedosPanel: () => <section data-testid="rebuttal-redos-panel" />,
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
  return host
}

describe("Practice Drills tab", () => {
  it("does not show the Other round tools row", async () => {
    const el = await renderDrillsTab()
    expect(el.querySelector('nav[aria-label="Other round tools"]')).toBeNull()
    expect(el.textContent).not.toContain("Other round tools")
  })

  it("still mounts Rebuttal Redos, Rebuttal Playlists, and Practice Drills", async () => {
    const el = await renderDrillsTab()
    expect(el.querySelector('[data-testid="rebuttal-redos-panel"]')).not.toBeNull()
    expect(el.querySelector('[data-testid="rebuttal-playlists-panel"]')).not.toBeNull()
    expect(el.querySelector('[data-testid="practice-drills-panel"]')).not.toBeNull()
  })
})
