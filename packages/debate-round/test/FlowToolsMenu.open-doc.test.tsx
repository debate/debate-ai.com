// @vitest-environment jsdom
/**
 * @fileoverview `FlowToolsMenu`'s **Open flow as doc**: disabled without a
 * flow, saves the selected flow (with its round's title) to the user's files
 * and opens the editor, shows a sign-in error under the item on a 401, and
 * never saves twice while a save is in flight. A save links the flow to the
 * new file; a linked flow offers **Open saved doc** (checks the file, no new
 * save) and **Save new copy**, unlinks a deleted doc and refuses another
 * account's. The Radix dropdown (not
 * openable in jsdom) is replaced by a flat stand-in whose items call
 * `onSelect` the way Radix does; the flow store is real.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createElement, type ReactNode } from "react"

vi.mock("../src/ui/primitives/dropdown-menu", () => ({
  DropdownMenu: ({ children }: { children: ReactNode }) => createElement("div", null, children),
  DropdownMenuTrigger: ({ children }: { children: ReactNode }) => createElement("div", null, children),
  DropdownMenuContent: ({ children }: { children: ReactNode }) => createElement("div", null, children),
  DropdownMenuLabel: ({ children }: { children: ReactNode }) => createElement("div", null, children),
  DropdownMenuSeparator: () => createElement("hr"),
  DropdownMenuItem: ({ children, onSelect, disabled }: any) =>
    createElement(
      "button",
      { disabled, onClick: () => onSelect?.({ preventDefault: () => {} }) },
      children,
    ),
}))
vi.mock("../src/ui/primitives/tooltip", () => ({
  Tooltip: ({ children }: { children: ReactNode }) => createElement("div", null, children),
  TooltipTrigger: ({ children }: { children: ReactNode }) => createElement("div", null, children),
  TooltipContent: () => null,
}))
vi.mock("next/link", () => ({
  default: ({ children, href }: { children: ReactNode; href: string }) => createElement("a", { href }, children),
}))

import { FlowToolsMenu } from "../src/layout/FlowToolsMenu"
import { useFlowStore } from "../src/state/store"
import type { Flow, Round } from "../src/types/flow"
import { bodyText, buttons, cleanup, click, flush, mount } from "./dom-helpers"

const flow = {
  id: 1,
  content: "1AC",
  columns: ["1AC", "1NC"],
  children: [{ content: "Warming", children: [], index: 0, level: 1, focus: false }],
  roundId: 9,
} as unknown as Flow
const round = { id: 9, title: "Glenbrooks Octos", debaters: { aff: ["", ""], neg: ["", ""] }, judges: [] } as unknown as Round

const openDocButton = () => buttons().find((b) => b.textContent?.includes("Open flow as doc"))
const openSavedButton = () => buttons().find((b) => b.textContent?.includes("Open saved doc"))
const saveCopyButton = () => buttons().find((b) => b.textContent?.includes("Save new copy"))
const linkedFlow = { ...flow, savedDocId: 40 } as Flow
const storedFlow = () => useFlowStore.getState().flows[0]

beforeEach(() => {
  useFlowStore.setState({ rounds: [round], flows: [] } as never)
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe("FlowToolsMenu → Open flow as doc", () => {
  it("is disabled until a flow is selected", async () => {
    await mount(createElement(FlowToolsMenu, { currentFlow: null }))
    expect(openDocButton()!.disabled).toBe(true)
    expect(bodyText()).toContain("Select a flow first")
  })

  it("saves the flow with its round's title and opens the editor", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: 77 }), { status: 201 }))
    vi.stubGlobal("fetch", fetchMock)
    const navigate = vi.fn()
    await mount(createElement(FlowToolsMenu, { currentFlow: flow, navigate }))
    await click(openDocButton())
    await flush(5)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const body = JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string)
    expect(body.title).toBe("1AC — Glenbrooks Octos")
    expect(body.content).toContain('<h3 class="pmd-block">Warming</h3>')
    expect(body.requireAccount).toBe(true)
    expect(navigate).toHaveBeenCalledWith("/reason-editor?doc=77")
  })

  it("shows why under the item when the user is signed out, and doesn't navigate", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "x" }), { status: 401 })))
    const navigate = vi.fn()
    await mount(createElement(FlowToolsMenu, { currentFlow: flow, navigate }))
    await click(openDocButton())
    await flush(5)
    expect(document.querySelector('[role="alert"]')?.textContent).toBe("Sign in to save this flow to your files.")
    expect(navigate).not.toHaveBeenCalled()
    expect(openDocButton()!.disabled).toBe(false)
  })

  it("doesn't start a second save while one is in flight", async () => {
    let resolve!: (r: Response) => void
    const fetchMock = vi.fn(() => new Promise<Response>((r) => (resolve = r)))
    vi.stubGlobal("fetch", fetchMock)
    const navigate = vi.fn()
    await mount(createElement(FlowToolsMenu, { currentFlow: flow, navigate }))
    const button = openDocButton()!
    button.click()
    button.click()
    await flush(3)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(bodyText()).toContain("Saving to your files…")
    resolve(new Response(JSON.stringify({ id: 3 }), { status: 201 }))
    await flush(5)
    expect(navigate).toHaveBeenCalledWith("/reason-editor?doc=3")
  })

  it("links the flow to the file it just saved", async () => {
    useFlowStore.setState({ flows: [flow] } as never)
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ id: 77 }), { status: 201 })))
    const navigate = vi.fn()
    await mount(createElement(FlowToolsMenu, { currentFlow: flow, navigate }))
    await click(openDocButton())
    await flush(5)
    expect(storedFlow().savedDocId).toBe(77)
    expect(navigate).toHaveBeenCalledWith("/reason-editor?doc=77")
  })
})

describe("FlowToolsMenu → a flow with a saved doc", () => {
  it("offers Open saved doc and Save new copy instead of Open flow as doc", async () => {
    await mount(createElement(FlowToolsMenu, { currentFlow: linkedFlow }))
    expect(openSavedButton()).toBeDefined()
    expect(saveCopyButton()).toBeDefined()
    expect(openDocButton()).toBeUndefined()
  })

  it("ignores a malformed stored link", async () => {
    await mount(createElement(FlowToolsMenu, { currentFlow: { ...flow, savedDocId: "40" } as unknown as Flow }))
    expect(openDocButton()).toBeDefined()
    expect(openSavedButton()).toBeUndefined()
  })

  it("opens the linked doc after checking it, without saving again", async () => {
    const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }))
    vi.stubGlobal("fetch", fetchMock)
    const navigate = vi.fn()
    await mount(createElement(FlowToolsMenu, { currentFlow: linkedFlow, navigate }))
    await click(openSavedButton())
    await flush(5)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe("/api/doc/documents/40")
    expect(init.method).toBeUndefined()
    expect(navigate).toHaveBeenCalledWith("/reason-editor?doc=40")
  })

  it("still opens the doc when the check can't reach the server", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => {
      throw new TypeError("offline")
    }))
    const navigate = vi.fn()
    await mount(createElement(FlowToolsMenu, { currentFlow: linkedFlow, navigate }))
    await click(openSavedButton())
    await flush(5)
    expect(navigate).toHaveBeenCalledWith("/reason-editor?doc=40")
  })

  it("unlinks a doc that was deleted and says so, without navigating", async () => {
    useFlowStore.setState({ flows: [linkedFlow] } as never)
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })))
    const navigate = vi.fn()
    await mount(createElement(FlowToolsMenu, { currentFlow: linkedFlow, navigate }))
    await click(openSavedButton())
    await flush(5)
    expect(navigate).not.toHaveBeenCalled()
    expect(storedFlow().savedDocId).toBeUndefined()
    expect(document.querySelector('[role="status"]')?.textContent).toContain("was deleted")
  })

  it("refuses another account's doc but keeps the link", async () => {
    useFlowStore.setState({ flows: [linkedFlow] } as never)
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 403 })))
    const navigate = vi.fn()
    await mount(createElement(FlowToolsMenu, { currentFlow: linkedFlow, navigate }))
    await click(openSavedButton())
    await flush(5)
    expect(navigate).not.toHaveBeenCalled()
    expect(storedFlow().savedDocId).toBe(40)
    expect(document.querySelector('[role="alert"]')?.textContent).toContain("isn't in your files")
  })

  it("Save new copy saves again and re-links the flow", async () => {
    useFlowStore.setState({ flows: [linkedFlow] } as never)
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: 81 }), { status: 201 }))
    vi.stubGlobal("fetch", fetchMock)
    const navigate = vi.fn()
    await mount(createElement(FlowToolsMenu, { currentFlow: linkedFlow, navigate }))
    await click(saveCopyButton())
    await flush(5)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].method).toBe("POST")
    expect(storedFlow().savedDocId).toBe(81)
    expect(navigate).toHaveBeenCalledWith("/reason-editor?doc=81")
  })

  it("keeps the old link when Save new copy fails", async () => {
    useFlowStore.setState({ flows: [linkedFlow] } as never)
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 401 })))
    const navigate = vi.fn()
    await mount(createElement(FlowToolsMenu, { currentFlow: linkedFlow, navigate }))
    await click(saveCopyButton())
    await flush(5)
    expect(navigate).not.toHaveBeenCalled()
    expect(storedFlow().savedDocId).toBe(40)
    expect(document.querySelector('[role="alert"]')?.textContent).toBe("Sign in to save this flow to your files.")
  })
})
