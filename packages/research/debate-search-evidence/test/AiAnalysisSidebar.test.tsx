// @vitest-environment jsdom
/**
 * @fileoverview `CardActionsSidebar` / `AiAnalysisSidebar`: host the registered
 * MDX docs page-tool menus (not a parallel copy of those menus).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import { createElement, type ReactNode } from "react"

import { AiAnalysisSidebar } from "../src/components/card-viewer/AiAnalysisSidebar"
import { CardActionsSidebar } from "../src/components/card-viewer/CardActionsSidebar"
import {
  clearSharedCitesPageTools,
  registerSharedCitesPageTools,
  type SharedCitesActionsContext,
  type SharedCitesPageToolsModule,
} from "../src/components/card-viewer/shared-cites-page-tools"
import { click, mount } from "./helpers/mount"
import type { Mounted } from "./helpers/mount"

type Props = Parameters<typeof AiAnalysisSidebar>[0]
type Result = NonNullable<Props["selectedResult"]>

const result: Result = {
  id: 1,
  category: "DA",
  researchField: "Energy",
  argBlock: "Warming",
  summary: "Warming is bad",
  cite_short: "Smith 24",
  cite: "Smith 2024, Prof",
  readCount: 1,
  highlightLength: 10,
  textLength: 100,
  word_count: 20,
  html: "<p>Cut <b>text</b> here</p>",
  tag: "Warming causes extinction",
  year: "2024",
  page: "3",
}

const stubTools: SharedCitesPageToolsModule = {
  Root: ({ children }: { context: SharedCitesActionsContext; children: ReactNode }) =>
    createElement("div", { "data-testid": "tools-root" }, children),
  Surface: ({ children }: { children: ReactNode }) =>
    createElement("div", { "data-testid": "tools-surface" }, children),
  Toolbar: ({ context }: { context: SharedCitesActionsContext }) =>
    createElement(
      "div",
      {
        "data-testid": "card-action-tools",
        role: "toolbar",
        "aria-label": "Page tools",
        "data-page-key": context.pageKey,
        "data-has-card": context.card ? "1" : "0",
        "data-markdown": context.markdownUrl ? "1" : "0",
      },
      createElement("span", null, "Navigation"),
      createElement("span", null, "Ask AI"),
      createElement("span", null, "Edit"),
      createElement("span", null, "Marks"),
      createElement("span", null, "Voice"),
      createElement("span", null, "References"),
      createElement("span", null, "Info"),
      createElement("span", null, "Flow chart"),
    ),
  Viewer: ({ markdown }: { markdown: string }) =>
    createElement("div", { "data-testid": "shared-cites-mdx-body" }, markdown),
}

let view: Mounted

function render(patch: Partial<Props> = {}) {
  const props: Props = {
    selectedResult: result,
    customPrompt: "Explain this",
    setCustomPrompt: vi.fn(),
    aiResult: "",
    generating: false,
    handleGenerate: vi.fn(),
    handleCopy: vi.fn(),
    ...patch,
  }
  return mount(createElement(AiAnalysisSidebar, props)).then((v) => {
    view = v
    return props
  })
}

beforeEach(() => {
  registerSharedCitesPageTools(stubTools)
})
afterEach(async () => {
  await view?.unmount()
  clearSharedCitesPageTools()
})

describe("AiAnalysisSidebar", () => {
  it("renders the registered MDX page-tool toolbar", async () => {
    await render()
    expect(view.container.querySelector('[data-testid="card-actions-sidebar"]')).not.toBeNull()
    const tools = view.container.querySelector('[data-testid="card-action-tools"]')!
    expect(tools.getAttribute("data-has-card")).toBe("1")
    expect(tools.textContent).toMatch(/Ask AI/)
    expect(tools.textContent).toMatch(/Edit/)
    expect(tools.textContent).toMatch(/Marks/)
    expect(tools.textContent).toMatch(/Voice/)
    expect(tools.textContent).toMatch(/References/)
    expect(tools.textContent).toMatch(/Info/)
    expect(tools.textContent).toMatch(/Flow chart/)
  })

  it("calls both close and collapse from the header button", async () => {
    const onClose = vi.fn()
    const onCollapse = vi.fn()
    await render({ onClose, onCollapse })
    const header = view.container.querySelector("h3")!.parentElement!.querySelector("button")!
    await click(header)
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(onCollapse).toHaveBeenCalledTimes(1)
  })

  it("tolerates a header click with no callbacks", async () => {
    await render()
    await click(view.container.querySelector("h3")!.parentElement!.querySelector("button")!)
    expect(view.container.textContent).toContain("Actions")
  })

  it("shows an unavailable message when menus are not registered", async () => {
    clearSharedCitesPageTools()
    await render()
    expect(view.container.textContent).toMatch(/Page tools are unavailable/)
  })
})

describe("CardActionsSidebar", () => {
  it("passes toolsContext into the registered Toolbar", async () => {
    const toolsContext: SharedCitesActionsContext = {
      card: {
        id: 9,
        tag: "Tag",
        cite: "Cite",
        cite_short: "C 9",
        html: "<p>x</p>",
        summary: "s",
        word_count: 1,
        textLength: 1,
        highlightLength: 0,
        category: "DA",
        researchField: "F",
        argBlock: "B",
        year: "2024",
      },
      pageKey: "/cite/Test24",
      markdownUrl: "blob:abc",
      neighbours: {},
      breadcrumbs: [],
      outline: [],
    }
    view = await mount(
      createElement(CardActionsSidebar, {
        toolsContext,
      }),
    )
    const tools = view.container.querySelector('[data-testid="card-action-tools"]')!
    expect(tools.getAttribute("data-page-key")).toBe("/cite/Test24")
    expect(tools.getAttribute("data-markdown")).toBe("1")
    expect(tools.textContent).toMatch(/Ask AI/)
  })
})
