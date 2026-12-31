/** @vitest-environment jsdom */
import { renderToStaticMarkup } from "react-dom/server"
import { act } from "react"
import { afterEach, describe, expect, it, vi } from "vite-plus/test"

import { toolDataExportHref } from "../../../src/lib/tools/tool-data-export"
import { publishToolSyncSnapshot, resetToolSyncSnapshot } from "../../../src/lib/tools/tool-sync-store"
import { cleanup, mount } from "../../helpers/dom"

const flow = vi.hoisted(() => ({ props: null as null | Record<string, unknown> }))

vi.mock("@debate-ai/round", () => ({
  DebateFlowPage: (props: Record<string, unknown>) => {
    flow.props = props
    return <i data-flow />
  },
}))
vi.mock("@debate-ai/reason-docs/docs/ReasonDocsSidebarPanels", () => ({
  ReasonDocsSidebarPanels: ({
    sections,
    openInPlace,
  }: {
    sections?: string[]
    openInPlace?: boolean
  }) => <i data-docs-panels={(sections ?? []).join(",")} data-open-in-place={openInPlace ? "1" : "0"} />,
}))
vi.mock("@debate-ai/reason-docs/editor/ReasonEditorScreen", () => ({
  ReasonEditorScreen: ({ embedded }: { embedded?: boolean }) => (
    <i data-reason-editor={embedded ? "embedded" : "page"} />
  ),
}))
vi.mock("../../../src/lib/hooks/useSession", () => ({
  useSession: () => ({ user: { email: "ada@example.com", name: "Ada" } }),
}))
vi.mock("../../../src/components/round/DebatePageLoading", () => ({
  DebatePageLoading: () => <i data-debate-loading />,
}))

import { ViewerDebateFlowPage } from "../../../src/components/round/ViewerDebateFlowPage"

afterEach(() => {
  cleanup()
  resetToolSyncSnapshot()
})

const signIn = () => publishToolSyncSnapshot({ enabled: true, reconciled: true, results: [], resync: () => {} })

/** The start screen's header actions, rendered on their own. */
function startActions(): HTMLElement {
  const host = document.createElement("div")
  host.innerHTML = renderToStaticMarkup(<>{flow.props?.startScreenActions as never}</>)
  return host
}

/** The open round/flow top bar's host actions, rendered on their own. */
function roundActions(): HTMLElement {
  const host = document.createElement("div")
  host.innerHTML = renderToStaticMarkup(<>{flow.props?.roundActions as never}</>)
  return host
}

describe("ViewerDebateFlowPage", () => {
  it("passes the viewer, files-only docs panel, and debate loading fallback", () => {
    renderToStaticMarkup(<ViewerDebateFlowPage />)
    expect(flow.props?.viewerEmail).toBe("ada@example.com")
    expect(flow.props?.viewerName).toBe("Ada")
    const panel = flow.props?.personalFilesPanel as { props: { sections: string[]; openInPlace?: boolean } }
    expect(renderToStaticMarkup(panel as never)).toContain('data-docs-panels="files"')
    expect(renderToStaticMarkup(panel as never)).toContain('data-open-in-place="1"')
    expect(flow.props?.personalFileView).toBeUndefined()
    expect(typeof flow.props?.onPersonalFileClose).toBe("function")
    expect(renderToStaticMarkup(flow.props?.loadingFallback as never)).toContain("data-debate-loading")
  })

  it("opens a personal file in the round's main column instead of leaving FIAT", () => {
    mount(<ViewerDebateFlowPage />)
    const panel = flow.props?.personalFilesPanel as { props: { onOpenedInPlace?: () => void } }
    act(() => panel.props.onOpenedInPlace?.())
    const view = renderToStaticMarkup(flow.props?.personalFileView as never)
    expect(view).not.toContain("Back to round")
    expect(view).toContain('data-reason-editor="embedded"')
    act(() => (flow.props?.onPersonalFileClose as () => void)())
    expect(flow.props?.personalFileView).toBeUndefined()
  })

  it("puts the round workspace's account Download in the start screen header while signed in", () => {
    signIn()
    renderToStaticMarkup(<ViewerDebateFlowPage />)
    const link = startActions().querySelector<HTMLAnchorElement>("a[data-tool-data-export]")
    expect(link).not.toBeNull()
    expect(link!.getAttribute("href")).toBe(toolDataExportHref("/debate", "Debate FIAT"))
    expect(link!.hasAttribute("download")).toBe(true)
    expect(link!.className).toContain("h-8")
    const params = new URL(link!.getAttribute("href")!, "http://localhost").searchParams
    expect(params.get("export")).toBe("tool")
    expect(params.getAll("kind")).toEqual(["flows", "rounds"])
    expect(params.get("name")).toBe("Debate FIAT")
  })

  it("shows no Download signed out", () => {
    renderToStaticMarkup(<ViewerDebateFlowPage />)
    expect(startActions().querySelector("a[data-tool-data-export]")).toBeNull()
  })

  it("keeps the caller's start screen actions before the Download", () => {
    signIn()
    renderToStaticMarkup(<ViewerDebateFlowPage startScreenActions={<b data-host-action />} />)
    const host = startActions()
    const children = Array.from(host.children)
    expect(children.map((el) => el.tagName)).toEqual(["B", "A"])
    expect(children[0].hasAttribute("data-host-action")).toBe(true)
  })

  it("keeps the account Download off an open round's top bar", () => {
    signIn()
    renderToStaticMarkup(<ViewerDebateFlowPage />)
    expect(flow.props?.roundActions).toBeUndefined()
    expect(roundActions().querySelector("a[data-tool-data-export]")).toBeNull()
  })

  it("shows no top bar Download signed out", () => {
    renderToStaticMarkup(<ViewerDebateFlowPage />)
    expect(roundActions().querySelector("a[data-tool-data-export]")).toBeNull()
  })

  it("passes the caller's round actions through without adding a Download", () => {
    signIn()
    renderToStaticMarkup(<ViewerDebateFlowPage roundActions={<b data-host-round-action />} />)
    const children = Array.from(roundActions().children)
    expect(children.map((el) => el.tagName)).toEqual(["B"])
    expect(children[0].hasAttribute("data-host-round-action")).toBe(true)
    expect(roundActions().querySelector("a[data-tool-data-export]")).toBeNull()
  })
})
