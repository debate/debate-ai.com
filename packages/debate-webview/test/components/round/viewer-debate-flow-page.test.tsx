import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"

const flow = vi.hoisted(() => ({ props: null as null | Record<string, unknown> }))

vi.mock("@debate-ai/round", () => ({
  DebateFlowPage: (props: Record<string, unknown>) => {
    flow.props = props
    return <i data-flow />
  },
}))
vi.mock("@debate-ai/reason-docs/docs/ReasonDocsSidebarPanels", () => ({
  ReasonDocsSidebarPanels: ({ sections }: { sections?: string[] }) => (
    <i data-docs-panels={(sections ?? []).join(",")} />
  ),
}))
vi.mock("../../../src/lib/hooks/useSession", () => ({
  useSession: () => ({ user: { email: "ada@example.com", name: "Ada" } }),
}))

import { ViewerDebateFlowPage } from "../../../src/components/round/ViewerDebateFlowPage"

describe("ViewerDebateFlowPage", () => {
  it("passes the viewer and the files-only docs panel to the round workspace", () => {
    renderToStaticMarkup(<ViewerDebateFlowPage />)
    expect(flow.props?.viewerEmail).toBe("ada@example.com")
    expect(flow.props?.viewerName).toBe("Ada")
    const panel = flow.props?.personalFilesPanel as { props: { sections: string[] } }
    expect(renderToStaticMarkup(panel as never)).toContain('data-docs-panels="files"')
  })
})
