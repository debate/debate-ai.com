import type { ReactNode } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"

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

  it("is exactly one viewport high, with no spacer or extra min-height that would make the page scroll", () => {
    expect(classes).toContain("h-dvh")
    expect(classes.some((c) => /^(min-h-(?!dvh)|mb-|mt-|py-|pt-)/.test(c) && !c.startsWith("max-"))).toBe(false)
  })

  it("keeps clear of the phone dock inside its own box, and only below md", () => {
    expect(classes).toContain("pb-[calc(88px+env(safe-area-inset-bottom))]")
    expect(classes).toContain("md:pb-0")
  })

  it("grows with its content where the sidebar stacks above the pane", () => {
    expect(classes).toContain("max-[640px]:h-auto")
    expect(classes).toContain("max-[640px]:min-h-dvh")
  })
})
