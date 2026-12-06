// @vitest-environment jsdom
/**
 * @fileoverview `FlowToolsMenu`'s **Open flow as doc**: disabled without a
 * flow, saves the selected flow (with its round's title) to the user's files
 * and opens the editor, shows a sign-in error under the item on a 401, and
 * never saves twice while a save is in flight. The Radix dropdown (not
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

beforeEach(() => {
  useFlowStore.setState({ rounds: [round] } as never)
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
})
