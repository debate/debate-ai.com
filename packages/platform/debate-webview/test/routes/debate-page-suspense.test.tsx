/**
 * @fileoverview `/debate` must Suspense with {@link DebatePageLoading} so the
 * FIAT chunk download never paints an empty shell before the workspace mounts.
 */
import type { ReactNode } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vite-plus/test"

const suspense = vi.hoisted(() => ({ fallback: null as ReactNode }))

vi.mock("../../src/components/round/ViewerDebateFlowPage", () => ({
  ViewerDebateFlowPage: () => <i data-flow />,
}))
vi.mock("../../src/components/round/DebatePageLoading", () => ({
  DebatePageLoading: () => <i data-debate-loading />,
}))
vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  Suspense: ({ children, fallback }: { children?: ReactNode; fallback?: ReactNode }) => {
    suspense.fallback = fallback ?? null
    return <>{children}</>
  },
}))

import DebateHomePage from "../../src/routes/debate/page"

describe("/debate Suspense boundary", () => {
  it("uses DebatePageLoading as the Suspense fallback", () => {
    suspense.fallback = null
    expect(renderToStaticMarkup(<DebateHomePage />)).toContain("data-flow")
    expect(renderToStaticMarkup(<>{suspense.fallback}</>)).toContain("data-debate-loading")
  })
})
