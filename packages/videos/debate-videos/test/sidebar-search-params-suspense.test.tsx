/**
 * @fileoverview Sidebar chrome that calls `useSearchParams()` must wrap that
 * call in Suspense. After the half-collapsed icon rail became the default
 * app chrome, mount sites on `/`, `/docs`, `/docs/dev`, `/settings`, etc.
 * 500'd under local wrangler smoke with Next's missing-suspense CSR-bailout
 * error until {@link SidebarIconRail}, {@link ToolNavTree}, and
 * {@link VideoSidebarTree} each bounded their search-params reader.
 */
import type { ReactNode } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vite-plus/test"

const suspense = vi.hoisted(() => ({ seen: 0 }))

vi.mock("next/navigation", () => ({
  usePathname: () => "/research",
  useSearchParams: () => new URLSearchParams(),
}))

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children?: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))

vi.mock("../src/hooks/useVideoFeed", () => ({
  useVideoMeta: () => ({
    meta: null,
    counts: {
      total: 0,
      rounds: 0,
      lectures: 0,
      lecturesOnly: 0,
      topPicks: 0,
      byStyle: {},
      newTopPicks: 0,
      newByStyle: {},
    },
    lectureCategories: [],
    suggestions: { keywords: [], tournaments: [] },
    isLoading: false,
  }),
}))

vi.mock("@debate-ai/rankings/src/leaderboard/hooks/useSeasonRankingsSidebarCount", () => ({
  useSeasonRankingsSidebarCount: () => undefined,
}))

vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  Suspense: ({ children }: { children?: ReactNode }) => {
    suspense.seen += 1
    return <>{children}</>
  },
}))

import { SidebarIconRail } from "../src/components/navigation/sidebar-nav/SidebarIconRail"
import { ToolNavTree } from "../src/components/navigation/sidebar-nav/ToolNavTree"
import { VideoSidebarTree } from "../src/components/navigation/sidebar-nav/VideoSidebarTree"

describe("sidebar useSearchParams Suspense boundaries", () => {
  it("wraps SidebarIconRail so the half-collapsed rail does not 500 SSR", () => {
    suspense.seen = 0
    const html = renderToStaticMarkup(<SidebarIconRail />)
    expect(html).toContain('data-sidebar-rail')
    expect(suspense.seen).toBeGreaterThan(0)
  })

  it("wraps ToolNavTree the same way", () => {
    suspense.seen = 0
    renderToStaticMarkup(<ToolNavTree />)
    expect(suspense.seen).toBeGreaterThan(0)
  })

  it("wraps VideoSidebarTree the same way", () => {
    suspense.seen = 0
    const html = renderToStaticMarkup(<VideoSidebarTree />)
    expect(html).toContain("Debates")
    expect(suspense.seen).toBeGreaterThan(0)
  })
})
