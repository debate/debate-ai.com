/** @vitest-environment jsdom */
/**
 * @fileoverview AI Coach Mode, one of the round workspace's "Tools for this
 * round" (`FLOW_TOOL_LINKS`), shows the same **Other round tools** row as the
 * other targets, and only on its own Teamwork tab.
 */
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, describe, expect, it, vi } from "vite-plus/test"
import { FLOW_TOOL_LINKS } from "@debate-ai/round/src/round/flow-tool-links"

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
  const { coachingHref } = await import("../../../src/components/research/coaching-section-ids")
  const { useSearchParams } = await import("next/navigation")
  return {
    ...sections,
    coachingHref,
    preferredCoachingSection: (await import("../../../src/components/research/coaching-preferred-section"))
      .preferredCoachingSection,
    CoachingSectionPanels: ({ section }: { section: string }) => {
      if (section === "workspace") return <div data-testid="coach-hub" />
      if (section === "ai-coach") {
        return (
          <>
            <nav data-testid="cross-links" data-current={coachingHref("ai-coach")} />
            <section data-testid="ai-coach-panel" />
          </>
        )
      }
      if (section === "materials") {
        const linked = useSearchParams()?.get("material") ?? ""
        return <div data-testid="materials" data-linked={linked} />
      }
      if (section === "predictions") return <div data-testid="predictions" />
      return <div data-testid={section} />
    },
  }
})

import { coachingHref } from "../../../src/components/research/coaching-section-ids"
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

describe("Teamwork Coaching — Other round tools", () => {
  it("keys the AI Coach Mode row by the same href the round-tool list links to", () => {
    expect(FLOW_TOOL_LINKS.map((link) => link.href)).toContain(coachingHref("ai-coach"))
  })

  it("shows the row above the AI Coach Mode panel, leaving AI Coach Mode itself out", () => {
    const el = mount("section=ai-coach")
    const row = el.querySelector('[data-testid="cross-links"]')
    expect(row?.getAttribute("data-current")).toBe("/research?section=ai-coach")
    const panel = el.querySelector('[data-testid="ai-coach-panel"]')
    expect(panel).not.toBeNull()
    expect(row!.compareDocumentPosition(panel!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it.each(["materials", "calendar", "programs", "predictions", "laptopless", "institute"])(
    "does not show the row on the %s tab",
    (section) => {
      const el = mount(`section=${section}`)
      expect(el.querySelector('[data-testid="cross-links"]')).toBeNull()
    },
  )

  it("does not show the row on the Coach Workspace tab", () => {
    const el = mount("section=workspace")
    expect(el.querySelector('[data-testid="coach-hub"]')).not.toBeNull()
    expect(el.querySelector('[data-testid="cross-links"]')).toBeNull()
  })

  it("mounts Prediction Markets on its tab", () => {
    const el = mount("section=predictions")
    expect(el.querySelector('[data-testid="predictions"]')).not.toBeNull()
    expect(el.textContent).toContain("Prediction Markets")
  })
})

describe("Teamwork Coaching — Materials deep link", () => {
  it("hands the ?material= id to the Coach Materials panel", () => {
    const el = mount("section=materials&material=m%201")
    expect(el.querySelector('[data-testid="materials"]')?.getAttribute("data-linked")).toBe("m 1")
  })

  it("passes no id when the URL names none", () => {
    const el = mount("section=materials")
    expect(el.querySelector('[data-testid="materials"]')?.getAttribute("data-linked")).toBe("")
  })
})
