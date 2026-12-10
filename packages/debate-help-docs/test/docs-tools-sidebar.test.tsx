// @vitest-environment jsdom
/**
 * Docs tools sidebar host: open panels portal under the topbar, and only one
 * panel stays open at a time.
 */
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import {
  DocsToolsSidebarHost,
  DocsToolsSidebarPanel,
  useDocsToolsPanelEscape,
  useExclusiveDocsToolsPanel,
} from "../components/fumadocs/layout/docs-tools-sidebar"
import { useState } from "react"

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function Probe({ id, startOpen = false }: { id: string; startOpen?: boolean }) {
  const [open, setOpen] = useState(startOpen)
  useExclusiveDocsToolsPanel(id, open, setOpen)
  useDocsToolsPanelEscape(open, () => setOpen(false))
  return (
    <div>
      <button type="button" onClick={() => setOpen((value) => !value)}>
        {id}
      </button>
      <DocsToolsSidebarPanel open={open} label={id}>
        <span>{id} body</span>
      </DocsToolsSidebarPanel>
    </div>
  )
}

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

describe("docs tools sidebar", () => {
  it("portals an open panel into the host under the topbar", () => {
    act(() => {
      root.render(
        <>
          <DocsToolsSidebarHost />
          <Probe id="marks" startOpen />
        </>,
      )
    })
    const host = container.querySelector("[data-docs-tools-sidebar]")!
    expect(host.querySelector('[data-docs-tools-sidebar-panel="marks"]')?.textContent).toContain("marks body")
  })

  it("closes the previous panel when another opens", () => {
    act(() => {
      root.render(
        <>
          <DocsToolsSidebarHost />
          <Probe id="marks" startOpen />
          <Probe id="voice" />
        </>,
      )
    })
    expect(container.querySelector('[data-docs-tools-sidebar-panel="marks"]')).not.toBeNull()
    act(() => {
      Array.from(container.querySelectorAll("button"))
        .find((button) => button.textContent === "voice")!
        .click()
    })
    expect(container.querySelector('[data-docs-tools-sidebar-panel="marks"]')).toBeNull()
    expect(container.querySelector('[data-docs-tools-sidebar-panel="voice"]')?.textContent).toContain("voice body")
  })

  it("stays open when the document body is clicked, and closes on Escape", () => {
    act(() => {
      root.render(
        <>
          <DocsToolsSidebarHost />
          <Probe id="marks" startOpen />
        </>,
      )
    })
    expect(container.querySelector('[data-docs-tools-sidebar-panel="marks"]')).not.toBeNull()

    act(() => {
      document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }))
      document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }))
    })
    expect(container.querySelector('[data-docs-tools-sidebar-panel="marks"]')).not.toBeNull()

    act(() => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }))
    })
    expect(container.querySelector('[data-docs-tools-sidebar-panel="marks"]')).toBeNull()
  })
})
