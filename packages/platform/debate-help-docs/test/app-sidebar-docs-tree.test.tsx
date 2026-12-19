/** @vitest-environment jsdom */
/**
 * The docs layout portals the Learning page tree into the app sidebar's slot.
 * The slot can appear after this component mounts (DocsAppChrome streaming),
 * so the tree must wait for it rather than giving up on the first lookup.
 */
import { act, type ReactNode } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import type { Root as PageTree } from "fumadocs-core/page-tree"

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

vi.mock("next/navigation", () => ({
  usePathname: () => "/docs/features/timers",
}))

vi.mock("next/link", () => ({
  default: ({ href, children, className, ...rest }: { href: string; children?: ReactNode; className?: string }) => (
    <a href={href} className={className} {...rest}>
      {children}
    </a>
  ),
}))

vi.mock("@debate-ai/videos/src/components/navigation/sidebar-nav/sidebar-tool-sections", () => ({
  LEARNING_SECTION_TITLE: "Learn",
  LEARNING_LINKS: [{ href: "/practice/features", title: "Homepage", icon: () => null }],
  matchesLearningLink: () => false,
}))

import {
  APP_SIDEBAR_DOCS_SLOT_ID,
  AppSidebarDocsTree,
} from "../components/fumadocs/layout/app-sidebar-docs-tree"

const TREE = {
  $id: "root",
  name: "Docs",
  children: [
    { $id: "intro", type: "page", name: "Introduction", url: "/docs" },
    { $id: "features", type: "page", name: "Timers", url: "/docs/features/timers" },
  ],
} as PageTree

let root: Root
let container: HTMLElement

beforeEach(() => {
  container = document.createElement("div")
  document.body.append(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  document.getElementById(APP_SIDEBAR_DOCS_SLOT_ID)?.remove()
})

describe("AppSidebarDocsTree", () => {
  it("portals Learning into the app sidebar slot when it is already present", async () => {
    const slot = document.createElement("div")
    slot.id = APP_SIDEBAR_DOCS_SLOT_ID
    document.body.append(slot)

    await act(async () => {
      root.render(<AppSidebarDocsTree tree={TREE} />)
    })

    const nav = slot.querySelector('nav[aria-label="Docs"]')
    expect(nav).not.toBeNull()
    expect(slot.textContent).toContain("Learn")
    expect(slot.textContent).toContain("Timers")
    expect(slot.textContent).not.toContain("Introduction")
    // Linear-density row padding (not the older py-1.5 / px-2 chrome).
    expect(nav?.querySelector("a")?.className).toMatch(/py-1/)
    expect(nav?.querySelector("a")?.className).not.toMatch(/py-1\.5/)
    expect(nav?.querySelector("button")?.className).toMatch(/\[font-variant:small-caps\]/)
  })

  it("waits for the sidebar slot when it mounts after the docs layout", async () => {
    await act(async () => {
      root.render(<AppSidebarDocsTree tree={TREE} />)
    })
    expect(document.querySelector('nav[aria-label="Docs"]')).toBeNull()

    const slot = document.createElement("div")
    slot.id = APP_SIDEBAR_DOCS_SLOT_ID
    await act(async () => {
      document.body.append(slot)
    })

    expect(slot.querySelector('nav[aria-label="Docs"]')).not.toBeNull()
    expect(slot.textContent).toContain("Learn")
    expect(slot.textContent).toContain("Homepage")
  })
})
