// @vitest-environment jsdom
/**
 * Docs page title hides while suggest-edit mode is on.
 */
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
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
