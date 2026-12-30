/** @vitest-environment jsdom */
/**
 * @fileoverview AI Coach Mode on Teamwork mounts `CoachingSessionsPanel`
 * without an "Other round tools" cross-link row.
 */
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, describe, expect, it, vi } from "vite-plus/test"

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams("section=ai-coach") }))
vi.mock("@debate-ai/practice-rounds", () => ({
  CoachingSessionsPanel: () => <section data-testid="ai-coach-panel" />,
}))
vi.mock("@debate-ai/predictions/ui", () => ({ PredictionMarketsPanel: () => null }))
vi.mock("@debate-ai/team-collaboration", () => ({
  CoachingProgramsPanel: () => null,
  TeamCalendarPanel: () => null,
}))
vi.mock("@debate-ai/speech-writer", () => ({
  COACH_MATERIAL_LINK_PARAM: "material",
  CoachMaterialsPanel: () => null,
}))
vi.mock("../../../src/routes/coaching-programs/CoachingProgramRosterAnalyticsWithDrills", () => ({
  CoachingProgramRosterAnalyticsWithDrills: () => null,
}))
vi.mock("../../../src/components/coach/CoachHub", () => ({ CoachHub: () => null }))
vi.mock("../../../src/components/coach/DebateInstitutePanel", () => ({ DebateInstitutePanel: () => null }))
vi.mock("../../../src/routes/coaching/laptopless/page", () => ({ default: () => null }))
vi.mock("../../../src/components/research/StickerShopPanel", () => ({ StickerShopPanel: () => null }))

import { CoachingSectionPanels } from "../../../src/components/research/CoachPanels"

let root: Root | null = null
let host: HTMLDivElement | null = null

afterEach(() => {
  act(() => root?.unmount())
  host?.remove()
  root = null
  host = null
})

describe("CoachingSectionPanels — AI Coach Mode", () => {
  it("mounts the coach panel without an Other round tools row", async () => {
    host = document.createElement("div")
    document.body.appendChild(host)
    root = createRoot(host)
    await act(async () => root!.render(<CoachingSectionPanels section="ai-coach" />))
    expect(host.querySelector('[data-testid="ai-coach-panel"]')).not.toBeNull()
    expect(host.querySelector('nav[aria-label="Other round tools"]')).toBeNull()
    expect(host.textContent).not.toContain("Other round tools")
  })
})
