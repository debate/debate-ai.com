// @vitest-environment jsdom
/**
 * @fileoverview Shared Cites page chrome composes DocsPageHeader + the same
 * MDX docs page tools (HeaderToolbar). Edit and Flow chart nest under Marks;
 * the top-level toolbar keeps seven tools (Appearance after Info) on one
 * nowrap row so zoom cannot wrap Navigation … Appearance.
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { afterEach, describe, expect, it, vi } from "vite-plus/test"
import { createElement } from "react"
import { createRoot, type Root } from "react-dom/client"
import { act } from "react"

vi.mock("@debate-ai/videos/page-flow-chart", () => ({
  PageFlowChartButton: () =>
    createElement("button", { type: "button", "data-testid": "flow-chart" }, "Flow chart"),
}))

vi.mock("../components/guides/highlight-toggle", () => ({
  MarksMenu: ({ pageTools }: { pageTools?: unknown }) =>
    createElement(
      "div",
      { "data-testid": "marks-menu" },
      createElement("button", { type: "button" }, "Marks"),
      pageTools as never,
    ),
}))

vi.mock("../components/guides/suggest-edits", () => ({
  SuggestEditsRoot: ({ children }: { children: unknown }) => createElement("div", { "data-testid": "edit-root" }, children as never),
  SuggestEditsSurface: ({ children }: { children: unknown }) => createElement("div", { "data-testid": "edit-surface" }, children as never),
  SuggestEditsControl: () => createElement("button", { type: "button" }, "Edit"),
}))

vi.mock("../components/guides/voice-read-button", () => ({
  VoiceReadButton: () => createElement("button", { type: "button" }, "Voice"),
}))

vi.mock("../components/guides/references-panel", () => ({
  ReferencesPanelButton: () => createElement("button", { type: "button" }, "References"),
}))

vi.mock("../components/guides/page-ask-ai", () => ({
  PageAskAI: () => createElement("button", { type: "button" }, "Ask AI"),
}))

vi.mock("../components/guides/page-info", () => ({
  PageInfoButton: () => createElement("button", { type: "button" }, "Info"),
}))

vi.mock("../components/fumadocs/layout/page-navigation-menu", () => ({
  PageNavigationMenu: () => createElement("button", { type: "button" }, "Navigation"),
}))

vi.mock("../components/fumadocs/layout/docs-page-header", () => ({
  DocsPageHeader: ({ title }: { title: unknown }) =>
    createElement("header", { "data-testid": "docs-page-header" }, createElement("h1", null, title as never)),
}))

vi.mock("../components/fumadocs/layout/header-toolbar", () => ({
  HeaderToolbar: ({ children }: { children?: unknown }) =>
    createElement(
      "div",
      {
        role: "toolbar",
        "aria-label": "Page tools",
        className: "docs-header-toolbar flex min-w-0 flex-row flex-nowrap items-center gap-1.5 overflow-x-auto",
      },
      children as never,
      createElement("div", { "data-docs-tools-sidebar": "", id: "docs-tools-sidebar" }),
    ),
  ToolbarItem: ({ label, children }: { label: string; children?: unknown }) =>
    createElement("div", { "data-toolbar-item": label, className: "inline-flex min-w-0 shrink" }, children as never),
  ThemesToolbarButton: () =>
    createElement("div", { "data-toolbar-item": "Appearance" }, createElement("button", { type: "button" }, "Appearance")),
}))

vi.mock("../lib/fumadocs/page-stats", () => ({
  pageStats: () => ({
    words: 1,
    characters: 1,
    readingMinutes: 1,
    paragraphs: 1,
    sentences: 1,
    sections: 0,
    headings: 0,
    links: 0,
    images: 0,
    tables: 0,
    codeBlocks: 0,
    citations: 0,
    highlightedWords: 0,
    readability: { score: 50, band: "plain", difficulty: 50 },
  }),
}))

vi.mock("../lib/fumadocs/ask-ai-providers", () => ({
  DOCS_AI_PROVIDERS: ["claude"],
}))

vi.mock("../components/ui/button", () => ({
  buttonVariants: () => "btn",
}))

import { sharedCitesPageTools } from "../components/guides/shared-cites-page-tools"

const toolsSource = readFileSync(
  join(import.meta.dirname.replace(/\/test$/, ""), "components/guides/shared-cites-page-tools.tsx"),
  "utf8",
)
const toolbarCss = readFileSync(
  join(import.meta.dirname.replace(/\/test$/, ""), "styles/docs-header-toolbar.css"),
  "utf8",
)

let root: Root | null = null
let host: HTMLDivElement | null = null

afterEach(() => {
  act(() => {
    root?.unmount()
  })
  host?.remove()
  root = null
  host = null
})

describe("sharedCitesPageTools", () => {
  it("renders seven top-level tools with Appearance after Info, and nests Edit + Flow under Marks", () => {
    host = document.createElement("div")
    document.body.appendChild(host)
    root = createRoot(host)
    act(() => {
      root!.render(
        createElement(sharedCitesPageTools.Toolbar, {
          context: {
            card: {
              id: 1,
              tag: "Warming",
              cite: "Smith 2024",
              cite_short: "Smith 24",
              html: "<p><mark>claim</mark></p>",
              summary: "summary",
              word_count: 12,
              textLength: 40,
              highlightLength: 5,
              category: "DA",
              researchField: "Energy",
              argBlock: "Warming",
              year: "2024",
            },
            pageKey: "/cite/Smith24",
            markdownUrl: "blob:test",
            neighbours: {},
            breadcrumbs: [],
            outline: [{ title: "Claim", url: "#claim", depth: 2 }],
          },
        }),
      )
    })
    const text = host.textContent ?? ""
    for (const label of ["Navigation", "Ask AI", "Marks", "Voice", "References", "Info", "Appearance"]) {
      expect(text).toContain(label)
    }
    const info = host.querySelector('[data-toolbar-item="Info"]')
    const appearance = host.querySelector('[data-toolbar-item="Appearance"]')
    expect(info).not.toBeNull()
    expect(appearance).not.toBeNull()
    expect(info!.compareDocumentPosition(appearance!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    // Edit + Flow chart are composed into Marks, not top-level toolbar chips.
    expect(host.querySelector('[data-testid="marks-menu"]')?.textContent).toContain("Edit")
    expect(host.querySelector('[data-testid="marks-menu"] [data-testid="flow-chart"]')).not.toBeNull()
    expect(host.querySelector('[data-toolbar-item="Edit"]')).toBeNull()
    expect(host.querySelector('[data-toolbar-item="Flow chart"]')).toBeNull()
    expect(host.querySelector('[data-testid="card-action-tools"]')).not.toBeNull()
    expect(host.querySelector('[data-testid="docs-page-header"]')?.textContent).toContain("Warming")
    expect(host.querySelector("[data-docs-tools-sidebar]")).not.toBeNull()
    expect(host.querySelector(".docs-header-toolbar")?.className).toMatch(/flex-row/)
    expect(host.querySelector(".docs-header-toolbar")?.className).toMatch(/flex-nowrap/)
    expect(host.querySelector(".docs-header-toolbar")?.className).not.toMatch(/flex-wrap(?!-)/)
    expect(host.querySelector(".docs-header-toolbar")?.className).toMatch(/overflow-x-auto/)
    expect(sharedCitesPageTools.Viewer).toBeTypeOf("function")
  })

  it("loads the Synergy toolbar chip stylesheet so card buttons match docs MDX", () => {
    expect(toolsSource).toMatch(/docs-header-toolbar\.css/)
    expect(toolbarCss).toMatch(/flex-direction:\s*column/)
    expect(toolbarCss).toMatch(/min-width:\s*3\.35rem/)
    expect(toolbarCss).toMatch(/font-size:\s*0\.6875rem/)
    expect(toolbarCss).toMatch(/\[data-shared-cites-page-chrome\]/)
    // Docs breadcrumbs stick under a 3.5rem topbar Shared Cites does not have.
    expect(toolbarCss).toMatch(
      /\[data-shared-cites-page-chrome\]\s+\.docs-page-breadcrumbs\s*\{[\s\S]*?position:\s*static/,
    )
    // overflow-x: auto on the chip row clips the CSS Navigation menu.
    expect(toolbarCss).toMatch(
      /\[data-shared-cites-page-chrome\]\s+\.docs-header-toolbar\s*\{[\s\S]*?overflow:\s*visible/,
    )
  })
})
