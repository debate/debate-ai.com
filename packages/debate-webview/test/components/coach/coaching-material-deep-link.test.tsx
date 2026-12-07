/** @vitest-environment jsdom */
/**
 * @fileoverview A coach material deep link (`/coaching?material=<id>`) lands
 * on Coach Materials whichever tab the page was last left on, and
 * `?stage=` links open the Coach Workspace tab that owns the stages.
 */
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, describe, expect, it, vi } from "vitest"

let search = ""
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(search) }))
vi.mock("@debate-ai/practice-rounds", () => ({
  CoachingSessionsPanel: () => <section data-testid="ai-coach-panel" />,
  RoundToolsCrossLinks: () => null,
}))
vi.mock("@debate-ai/team-collaboration", () => ({
  CoachingProgramsPanel: () => <div data-testid="programs" />,
  TeamCalendarPanel: () => <div data-testid="calendar" />,
}))
vi.mock("@debate-ai/speech-writer", () => ({
  COACH_MATERIAL_LINK_PARAM: "material",
  CoachMaterialsPanel: ({ linkedMaterialId }: { linkedMaterialId?: string | null }) => (
    <div data-testid="materials" data-linked={linkedMaterialId ?? ""} />
  ),
}))
vi.mock("@debate-ai/predictions/ui", () => ({ PredictionMarketsPanel: () => <div data-testid="predictions" /> }))
vi.mock("../../../src/routes/coaching-programs/CoachingProgramRosterAnalyticsWithDrills", () => ({
  CoachingProgramRosterAnalyticsWithDrills: () => null,
}))
vi.mock("../../../src/components/coach/DebateInstitutePanel", () => ({
  DebateInstitutePanel: () => <div data-testid="institute" />,
}))
vi.mock("../../../src/routes/coaching/laptopless/page", () => ({ default: () => <div data-testid="laptopless" /> }))
vi.mock("../../../src/components/coach/CoachHub", () => ({
  COACH_STAGE_PARAM: "stage",
  CoachHub: () => <div data-testid="coach-hub" />,
  isCoachStageId: (value: unknown) => ["flow", "coaching", "prep", "scouting", "practice"].includes(value as string),
}))

import { CoachingWorkspace, preferredCoachingSection } from "../../../src/components/coach/CoachingWorkspace"

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: Root | null = null
let host: HTMLDivElement | null = null

function mount(query: string) {
  search = query
  host = document.createElement("div")
  document.body.appendChild(host)
  root = createRoot(host)
  act(() => root!.render(<CoachingWorkspace />))
  return host
}

afterEach(() => {
  act(() => root?.unmount())
  host?.remove()
  root = null
  host = null
  search = ""
  localStorage.clear()
})

const q = (query: string) => new URLSearchParams(query)

describe("preferredCoachingSection", () => {
  it("opens Coach Materials for a material link with no tab or stage", () => {
    expect(preferredCoachingSection(q("material=mat-1"))).toBe("materials")
    expect(preferredCoachingSection(q("material=mat-1"), "calendar")).toBe("materials")
  })

  it("opens the Coach Workspace for a stage, in ?stage= or the legacy ?section=", () => {
    expect(preferredCoachingSection(q("stage=coaching&material=mat-1"))).toBe("workspace")
    expect(preferredCoachingSection(q("section=practice"))).toBe("workspace")
    expect(preferredCoachingSection(q("stage=prep"), "calendar")).toBe("workspace")
  })

  it("falls back to the route's tab, ignoring a blank material or unknown stage", () => {
    expect(preferredCoachingSection(q("material=%20%20"), "programs")).toBe("programs")
    expect(preferredCoachingSection(q("stage=nope"))).toBeUndefined()
    expect(preferredCoachingSection(null, "institute")).toBe("institute")
    expect(preferredCoachingSection(undefined)).toBeUndefined()
  })
})

describe("CoachingWorkspace — coach material links", () => {
  it("opens Coach Materials on the linked material, over the remembered tab", () => {
    localStorage.setItem("coachingSection", "calendar")
    const el = mount("material=mat-1")
    expect(el.querySelector('[data-testid="materials"]')?.getAttribute("data-linked")).toBe("mat-1")
    expect(el.querySelector('[data-testid="calendar"]')).toBeNull()
  })

  it("lets an explicit ?section= tab win over the link", () => {
    const el = mount("section=programs&material=mat-1")
    expect(el.querySelector('[data-testid="programs"]')).not.toBeNull()
    expect(el.querySelector('[data-testid="materials"]')).toBeNull()
  })

  it("opens the Coach Workspace for a ?stage= link, over the remembered tab", () => {
    localStorage.setItem("coachingSection", "calendar")
    const el = mount("stage=coaching&material=mat-1")
    expect(el.querySelector('[data-testid="coach-hub"]')).not.toBeNull()
    expect(el.querySelector('[data-testid="calendar"]')).toBeNull()
  })

  it("keeps the remembered tab when the URL names nothing", async () => {
    localStorage.setItem("coachingSection", "calendar")
    const el = mount("")
    await act(async () => {})
    expect(el.querySelector('[data-testid="calendar"]')).not.toBeNull()
  })
})
