// @vitest-environment jsdom
/**
 * Docs toolbar Edit control (`SuggestEditsToolbarItem`): the visible label is
 * "Edit", and the tip toggles between enter / leave edit mode.
 */
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test"
import {
  SuggestEditsRoot,
  SuggestEditsToolbarItem,
} from "../components/guides/suggest-edits"
import { TooltipProvider } from "../components/ui/tooltip"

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

async function mount() {
  await act(async () => {
    root.render(
      <TooltipProvider>
        <SuggestEditsRoot page="/docs/features/videos" title="Videos" markdownUrl="/docs/features/videos.mdx">
          <SuggestEditsToolbarItem />
        </SuggestEditsRoot>
      </TooltipProvider>,
    )
  })
}

const button = () => container.querySelector<HTMLButtonElement>("button[aria-pressed]")!

describe("SuggestEditsToolbarItem", () => {
  it("labels the control Edit (not Suggest edits)", async () => {
    await mount()
    const btn = button()
    expect(btn).toBeTruthy()
    expect(btn.textContent).toMatch(/Edit/)
    expect(btn.textContent).not.toMatch(/Suggest edits/)
    expect(btn.getAttribute("aria-pressed")).toBe("false")
  })

  it("toggles into edit mode when clicked", async () => {
    await mount()
    await act(async () => {
      button().click()
    })
    expect(button().getAttribute("aria-pressed")).toBe("true")
  })
})
