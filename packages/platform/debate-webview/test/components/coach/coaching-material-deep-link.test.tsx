/** @vitest-environment jsdom */
/**
 * @fileoverview A coach material deep link (`/research?material=<id>`) lands
 * on Coach Materials whichever tab Teamwork was last left on, and
 * `?stage=` links open the Coach Workspace hub tab that owns the stages.
 */
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, describe, expect, it, vi } from "vite-plus/test"

let search = ""
vi.mock("next/navigation", () => ({
  usePathname: () => "/research",
  useSearchParams: () => new URLSearchParams(search),
  useRouter: () => ({ replace: vi.fn() }),
}))
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))
vi.mock("../../../src/components/research/PrepPanels", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../src/components/research/PrepPanels")>()),
  PrepSectionPanels: () => null,
}))
vi.mock("../../../src/components/research/ResearchPanels", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../src/components/research/ResearchPanels")>()
  return {
    ...actual,
    ResearchSectionPanels: () => null,
    ResearchSampleBar: () => null,
    ResearchIdentityCard: () => null,
    useResearchWorkspace: () => ({ sampleVersion: 0 }),
  }
})
vi.mock("../../../src/components/hubs/SampleDataBar", () => ({ SampleDataBar: () => null }))
vi.mock("../../../src/lib/hooks/useSession", () => ({ useSession: () => ({ user: null }) }))
vi.mock("../../../src/components/research/CoachPanels", async () => {
  const sections = await import("../../../src/components/research/coaching-sections")
  const { useSearchParams } = await import("next/navigation")
  return {
    ...sections,
    coachingHref: (id: string) => `/research?section=${id}`,
    preferredCoachingSection: (await import("../../../src/components/research/coaching-preferred-section"))
      .preferredCoachingSection,
    CoachingSectionPanels: ({ section }: { section: string }) => {
      if (section === "workspace") return <div data-testid="coach-hub" />
      if (section === "materials") {
        const linked = useSearchParams()?.get("material") ?? ""
        return <div data-testid="materials" data-linked={linked} />
      }
      if (section === "calendar") return <div data-testid="calendar" />
      if (section === "programs") return <div data-testid="programs" />
      return <div data-testid={section} />
    },
  }
})

import { preferredCoachingSection } from "../../../src/components/research/coaching-preferred-section"
import { ResearchHub } from "../../../src/components/research/ResearchHub"

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: Root | null = null
let host: HTMLDivElement | null = null

function mount(query: string) {
  search = query
  host = document.createElement("div")
  document.body.appendChild(host)
  root = createRoot(host)
  act(() => root!.render(<ResearchHub />))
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
    expect(preferredCoachingSection(q("section=practice"))).toBeUndefined()
    expect(preferredCoachingSection(q("stage=practice"))).toBeUndefined()
    expect(preferredCoachingSection(q("stage=prep"), "calendar")).toBe("workspace")
  })

  it("falls back to the route's tab, ignoring a blank material or unknown stage", () => {
    expect(preferredCoachingSection(q("material=%20%20"), "programs")).toBe("programs")
    expect(preferredCoachingSection(q("stage=nope"))).toBeUndefined()
    expect(preferredCoachingSection(null, "institute")).toBe("institute")
    expect(preferredCoachingSection(undefined)).toBeUndefined()
  })
})

describe("Teamwork — coach material links", () => {
  it("opens Coach Materials on the linked material, over the remembered tab", () => {
    localStorage.setItem("researchHubSection", "calendar")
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
    localStorage.setItem("researchHubSection", "calendar")
    const el = mount("stage=coaching&material=mat-1")
    expect(el.querySelector('[data-testid="coach-hub"]')).not.toBeNull()
    expect(el.querySelector('[data-testid="calendar"]')).toBeNull()
  })

  it("keeps the remembered tab when the URL names nothing", async () => {
    localStorage.setItem("researchHubSection", "calendar")
    const el = mount("")
    await act(async () => {})
    expect(el.querySelector('[data-testid="calendar"]')).not.toBeNull()
  })

  it("migrates the former coachingSection memory into Teamwork", async () => {
    localStorage.setItem("coachingSection", "programs")
    const el = mount("")
    await act(async () => {})
    expect(el.querySelector('[data-testid="programs"]')).not.toBeNull()
    expect(localStorage.getItem("researchHubSection")).toBe("programs")
    expect(localStorage.getItem("coachingSection")).toBeNull()
  })
})
