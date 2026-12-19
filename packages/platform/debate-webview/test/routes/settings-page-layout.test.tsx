import type { ReactNode } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vite-plus/test"

vi.mock("../../src/components/settings/debate-editor/DebateEditorSettingsPanel", () => ({
  DebateEditorSettingsPanel: () => <i data-panel />,
}))
vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  Suspense: ({ children }: { children?: ReactNode }) => <>{children}</>,
}))

import SettingsPage from "../../src/routes/settings/page"

describe("/settings page frame", () => {
  const html = renderToStaticMarkup(<SettingsPage />)
  const classes = /class="([^"]*)"/.exec(html)![1].split(" ")

  it("fills the viewport without an empty padded strip that would open blank page scroll", () => {
    // Below md the page shortens for the dock; at md+ it is one dvh. Overflow
    // is clipped so children cannot stretch the outer scroller.
    expect(classes).toContain("h-[calc(100dvh-88px-env(safe-area-inset-bottom))]")
    expect(classes).toContain("md:h-dvh")
    expect(classes).toContain("overflow-hidden")
    expect(classes).toContain("min-h-0")
    expect(classes.some((c) => /^(mb-|mt-|py-|pt-)/.test(c))).toBe(false)
    // No viewport-wide bottom padding on the default (641px–md) frame — that
    // was an empty strip under the panel. Padding is only for the stacked
    // (≤640px) layout where the page grows with content.
    expect(classes.some((c) => c === "pb-[calc(88px+env(safe-area-inset-bottom))]")).toBe(false)
    expect(classes).not.toContain("md:pb-0")
  })

  it("pads for the phone dock only where the sidebar stacks and the page grows", () => {
    expect(classes).toContain("max-[640px]:pb-[calc(88px+env(safe-area-inset-bottom))]")
    expect(classes).toContain("max-[640px]:overflow-visible")
  })

  it("grows with its content where the sidebar stacks above the pane", () => {
    expect(classes).toContain("max-[640px]:h-auto")
    expect(classes).toContain("max-[640px]:min-h-dvh")
  })
})
