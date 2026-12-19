/** @vitest-environment jsdom */
/**
 * @fileoverview The Judge Profiles prep tab hands its `?judge=<judgeId>` deep
 * link (`buildJudgeProfileOpenHref`, used by Settings → Saved data → Manage)
 * to `JudgeProfilesPanel` as `linkedJudgeId`; `@debate-ai/speech-writer`
 * doesn't read the URL itself.
 */
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, describe, expect, it, vi } from "vite-plus/test"

let search = ""
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(search) }))
vi.mock("@debate-ai/round", () => ({
  OpponentTeamProfilesPanel: () => <div data-testid="opponents" />,
  PreRoundBriefingsPanel: () => <div data-testid="briefings" />,
  StrategyPanel: () => <div data-testid="strategy" />,
}))
vi.mock("@debate-ai/speech-writer", () => ({
  JUDGE_PROFILE_LINK_PARAM: "judge",
  JUDGE_ROUND_LINK_PARAM: "judgeRound",
  JudgeProfilesPanel: ({
    linkedJudgeId,
    linkedJudgeRoundId,
  }: {
    linkedJudgeId?: string | null
    linkedJudgeRoundId?: string | null
  }) => <div data-testid="judges" data-linked={linkedJudgeId ?? "none"} data-linked-round={linkedJudgeRoundId ?? "none"} />,
}))

import { PrepSectionPanels } from "../../../src/components/research/PrepPanels"
import type { PrepSectionId } from "../../../src/components/research/prep-section-ids"

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: Root | null = null
let host: HTMLDivElement | null = null

function mount(section: PrepSectionId, query: string) {
  search = query
  host = document.createElement("div")
  document.body.appendChild(host)
  root = createRoot(host)
  act(() => root!.render(<PrepSectionPanels section={section} />))
  return host
}

afterEach(() => {
  act(() => root?.unmount())
  host?.remove()
  root = null
  host = null
  search = ""
})

describe("PrepSectionPanels judge deep link", () => {
  it("passes ?judge= to the Judge Profiles panel", () => {
    const view = mount("judges", "section=judges&judge=Jane%20Smith")
    expect(view.querySelector('[data-testid="judges"]')?.getAttribute("data-linked")).toBe("Jane Smith")
  })

  it("passes nothing without the param", () => {
    const view = mount("judges", "section=judges")
    expect(view.querySelector('[data-testid="judges"]')?.getAttribute("data-linked")).toBe("none")
    expect(view.querySelector('[data-testid="judges"]')?.getAttribute("data-linked-round")).toBe("none")
  })

  it("passes ?judgeRound= to the panel as the linked logged round", () => {
    const view = mount("judges", "section=judges&judgeRound=round-1")
    const panel = view.querySelector('[data-testid="judges"]')
    expect(panel?.getAttribute("data-linked-round")).toBe("round-1")
    expect(panel?.getAttribute("data-linked")).toBe("none")
  })

  it("mounts only the requested tab's panel", () => {
    const view = mount("opponents", "section=opponents&judge=Jane")
    expect(view.querySelector('[data-testid="opponents"]')).not.toBeNull()
    expect(view.querySelector('[data-testid="judges"]')).toBeNull()
  })
})
