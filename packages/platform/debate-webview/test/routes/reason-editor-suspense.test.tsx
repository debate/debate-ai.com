/**
 * @fileoverview `/reason-editor` must wrap `ReasonEditorScreen` in Suspense.
 * The screen (and its route-sync / share children) call `useSearchParams()`,
 * and Next.js fails the production render with a 500 unless a Suspense
 * boundary sits above that call — the same CSR-bailout pattern as `/login`
 * and `/settings`.
 */
import type { ReactNode } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vite-plus/test"

const suspense = vi.hoisted(() => ({ seen: 0 }))

vi.mock("@debate-ai/reason-docs/editor/ReasonEditorScreen", () => ({
  ReasonEditorScreen: () => <i data-editor />,
}))
vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  Suspense: ({ children }: { children?: ReactNode }) => {
    suspense.seen += 1
    return <>{children}</>
  },
}))

import ReasonEditorPage from "../../src/routes/reason-editor/page"
import ReasonEditorDocumentPage from "../../src/routes/reason-editor/[slug]/page"

describe("/reason-editor Suspense boundary", () => {
  it("wraps the bare editor route so useSearchParams does not 500", () => {
    suspense.seen = 0
    expect(renderToStaticMarkup(<ReasonEditorPage />)).toContain("data-editor")
    expect(suspense.seen).toBeGreaterThan(0)
  })

  it("wraps the slug route the same way", () => {
    suspense.seen = 0
    expect(renderToStaticMarkup(<ReasonEditorDocumentPage />)).toContain("data-editor")
    expect(suspense.seen).toBeGreaterThan(0)
  })
})
