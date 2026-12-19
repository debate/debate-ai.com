// @vitest-environment jsdom
/**
 * @fileoverview `SpeechDocLinkPicker`: fetching the user's recent editor
 * documents when the menu opens (loading/error/empty/list states), linking and
 * unlinking a speech doc, and hiding itself without a flow. The Radix dropdown
 * (not openable in jsdom) is replaced by a flat stand-in; link storage is real.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import { createElement, type ReactNode } from "react"

vi.mock("../src/ui/primitives/dropdown-menu", () => ({
  DropdownMenu: ({ children, onOpenChange }: any) =>
    createElement("div", null, createElement("button", { "data-testid": "open", onClick: () => onOpenChange?.(true) }, "open"), children),
  DropdownMenuTrigger: ({ children }: { children: ReactNode }) => createElement("div", null, children),
  DropdownMenuContent: ({ children }: { children: ReactNode }) => createElement("div", null, children),
  DropdownMenuLabel: ({ children }: { children: ReactNode }) => createElement("div", null, children),
  DropdownMenuSeparator: () => createElement("hr"),
  DropdownMenuItem: ({ children, onClick, disabled }: any) => createElement("button", { onClick, disabled }, children),
}))

import { SpeechDocLinkPicker } from "../src/controls/SpeechDocLinkPicker"
import * as links from "../src/state/speechDocLinks"
import type { Flow } from "../src/types/flow"
import { bodyText, buttonByText, cleanup, click, flush, mount } from "./dom-helpers"

const flow = { id: 3, roundId: 9 } as unknown as Flow
const el = (props: Record<string, unknown> = {}) =>
  createElement(SpeechDocLinkPicker, { flow, speechName: "1AC", link: null, ...props } as any)

const openMenu = async () => {
  await click(document.querySelector('[data-testid="open"]'))
  await flush(5)
}

beforeEach(() => {
  vi.restoreAllMocks()
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe("SpeechDocLinkPicker", () => {
  it("renders nothing when there is no flow", async () => {
    const m = await mount(el({ flow: null }))
    expect(m.container.innerHTML).toBe("")
  })

  it("titles the trigger by whether a doc is linked", async () => {
    await mount(el())
    expect(document.querySelector('[aria-label="Choose 1AC speech doc"]')!.getAttribute("title")).toBe(
      "Link a document as the 1AC speech doc",
    )
    cleanup()
    await mount(el({ link: { docId: 1, title: "My Case" } }))
    expect(document.querySelector('[aria-label="Choose 1AC speech doc"]')!.getAttribute("title")).toBe("1AC speech doc: My Case")
  })

  it("lists recent files newest first, hiding folders, and links the clicked one", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => [
          { id: 1, title: "Old", updatedAt: "2024-01-01T00:00:00Z" },
          { id: 2, title: "Folder", updatedAt: "2025-01-01T00:00:00Z", isFolder: true },
          { id: 3, title: "", updatedAt: "2025-06-01T00:00:00Z" },
        ],
      })),
    )
    const setLink = vi.spyOn(links, "setSpeechDocLink").mockImplementation(() => {})
    await mount(el())
    await openMenu()
    expect(fetch).toHaveBeenCalledWith("/api/doc/documents")
    const text = bodyText()
    expect(text).toContain("Untitled")
    expect(text).toContain("Old")
    expect(text).not.toContain("Folder")
    expect(text.indexOf("Untitled")).toBeLessThan(text.indexOf("Old"))
    await click(buttonByText("Old"))
    expect(setLink).toHaveBeenCalledWith("round-9", "1AC", { id: 1, title: "Old", updatedAt: "2024-01-01T00:00:00Z" })
  })

  it("says so when there are no documents", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => [] })))
    await mount(el())
    await openMenu()
    expect(bodyText()).toContain("No documents yet.")
  })

  it("shows a loading row while the request is pending", async () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})))
    await mount(el())
    await openMenu()
    expect(bodyText()).toContain("Loading…")
  })

  it.each([
    ["a non-ok response", async () => ({ ok: false, status: 500, json: async () => [] })],
    ["a network failure", async () => Promise.reject(new Error("offline"))],
  ])("shows an error for %s", async (_label, impl) => {
    vi.stubGlobal("fetch", vi.fn(impl as never))
    await mount(el())
    await openMenu()
    expect(bodyText()).toContain("Couldn't load your documents.")
  })

  it("unlinks via either the flow-doc item or the unlink item", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => [] })))
    const clear = vi.spyOn(links, "clearSpeechDocLink").mockImplementation(() => {})
    await mount(el({ link: { docId: 4, title: "Linked" } }))
    await click(buttonByText("Flow speech doc"))
    expect(clear).toHaveBeenCalledWith("round-9", "1AC")
    clear.mockClear()
    await click(buttonByText("Unlink “Linked”"))
    expect(clear).toHaveBeenCalledWith("round-9", "1AC")
  })

  it("scopes the link to the flow when it has no round", async () => {
    const clear = vi.spyOn(links, "clearSpeechDocLink").mockImplementation(() => {})
    await mount(el({ flow: { id: 3 } }))
    await click(buttonByText("Flow speech doc"))
    expect(clear).toHaveBeenCalledWith("flow-3", "1AC")
  })
})
