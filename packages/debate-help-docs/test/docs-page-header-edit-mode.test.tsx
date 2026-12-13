// @vitest-environment jsdom
/**
 * Docs page title hides while suggest-edit mode is on.
 */
import { act, type ReactNode } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...props
  }: {
    href: string
    children?: ReactNode
    className?: string
    title?: string
    "aria-label"?: string
    "aria-current"?: "page" | "true" | undefined
  }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}))

import { DocsPageHeader } from "../components/fumadocs/layout/docs-page-header"
import {
  SuggestEditsControl,
  SuggestEditsRoot,
} from "../components/guides/suggest-edits"

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  container = document.createElement("div")
  document.body.append(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

describe("DocsPageHeader in suggest-edit mode", () => {
  it("hides the page title while editing", async () => {
    await act(async () => {
      root.render(
        <SuggestEditsRoot page="/docs/x" title="Videos" markdownUrl="/docs/x.mdx">
          <DocsPageHeader title="Videos" breadcrumbs={[]} />
          <SuggestEditsControl />
        </SuggestEditsRoot>,
      )
    })
    expect(container.querySelector("h1")?.textContent).toBe("Videos")
    await act(async () => {
      container.querySelector<HTMLButtonElement>("button[aria-pressed]")!.click()
    })
    expect(container.querySelector("h1")).toBeNull()
  })
})

describe("DocsPageHeader chrome", () => {
  it("shows description, Built-with chips, and neighbour controls", async () => {
    await act(async () => {
      root.render(
        <DocsPageHeader
          title="Plugin Tools & Apps Marketplace"
          breadcrumbs={[
            {
              name: "Help Guide",
              url: "/docs/features",
              siblings: [{ name: "Help Guide", url: "/docs/features", current: true }],
            },
          ]}
          description="Build third-party tools on the Debate AI API"
          builtWith={[
            { label: "REST API", href: "https://debate-ai.com/api" },
            { label: "MCP" },
          ]}
          previous={{ name: "UI & Navigation", url: "/docs/features/app-ui" }}
          next={{ name: "Cite Format", url: "/docs/features/cite-format" }}
        />,
      )
    })

    expect(container.querySelector("h1")?.textContent).toBe("Plugin Tools & Apps Marketplace")
    expect(container.textContent).toContain("Build third-party tools on the Debate AI API")
    expect(container.querySelector('[aria-label="Built with"]')?.textContent).toContain("REST API")
    expect(container.querySelector('a[href="https://debate-ai.com/api"]')?.textContent).toBe("REST API")
    expect(container.querySelector('nav[aria-label="Breadcrumb"]')).toBeTruthy()
    expect(
      container.querySelector('a[aria-label="Previous page: UI & Navigation"]'),
    ).toBeTruthy()
    expect(container.querySelector('a[aria-label="Next page: Cite Format"]')).toBeTruthy()
  })
})
