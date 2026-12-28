/**
 * @fileoverview The Prep Workspace merged into the Research Workspace, and
 * Research Agents opens beside the main sidebar. Every old prep address still
 * redirects to the matching Research Workspace tab, query string carried over.
 * Resolved through vinext's own config matchers against the real
 * `next.config.mjs`.
 */
import { describe, expect, it } from "vite-plus/test"
import { matchRedirect, requestContextFromRequest } from "vinext/config/config-matchers"
import { PAGE_ROUTES } from "@debate-ai/webview/routes"
import nextConfig from "../../next.config.mjs"

type Redirect = Parameters<typeof matchRedirect>[1][number]

const ORIGIN = "https://d.ebate.app"
const redirects = (await nextConfig.redirects!()) as Redirect[]

function redirectFor(path: string): { status: number; destination: string } | null {
  const url = new URL(path, ORIGIN)
  const match = matchRedirect(url.pathname, redirects, requestContextFromRequest(new Request(url)))
  return match ? { status: match.statusCode, destination: match.destination } : null
}

describe("Prep Workspace redirects", () => {
  it("sends the bare /practice/prep to the Research Workspace", () => {
    expect(redirectFor("/practice/prep")).toEqual({ status: 308, destination: "/research" })
  })

  it("sends each old prep tab to the same Round Prep tab", () => {
    for (const section of ["briefings", "strategy", "opponents", "judges", "notes", "stats"]) {
      const to = redirectFor(`/practice/prep?section=${section}`)
      expect(to?.status).toBe(308)
      expect(to?.destination).toBe("/research")
    }
  })

  it("keeps the two tabs that became Practice Debates tabs going there", () => {
    expect(redirectFor("/practice/prep?section=drills")?.destination).toBe("/practice/debates?section=drills")
    expect(redirectFor("/practice/prep?section=partners")?.destination).toBe("/practice/debates?section=partners")
  })

  it("sends the four old single-tool addresses to their Round Prep tab", () => {
    expect(redirectFor("/practice/briefings")?.destination).toBe("/research?section=briefings")
    expect(redirectFor("/practice/strategy")?.destination).toBe("/research?section=strategy")
    expect(redirectFor("/practice/opponents")?.destination).toBe("/research?section=opponents")
    expect(redirectFor("/practice/judges")?.destination).toBe("/research?section=judges")
  })

  it("sends the old Prep Notes address to Teamwork's Coach Workspace Prep stage", () => {
    expect(redirectFor("/practice/prep-notes")?.destination).toBe("/research?section=workspace&stage=prep")
  })

  it("sends the Coaching page into Teamwork, carrying section query when present", () => {
    expect(redirectFor("/coaching")).toEqual({ status: 308, destination: "/research" })
    expect(redirectFor("/coaching?section=ai-coach")?.destination).toBe("/research")
    expect(redirectFor("/coaching/ai-coach")?.destination).toBe("/research?section=ai-coach")
    expect(redirectFor("/coaching/programs")?.destination).toBe("/research?section=programs")
    expect(redirectFor("/coaching/leaderboard")).toBeNull()
  })

  it("moves the help docs' Prep Workspace section to the Research page", () => {
    expect(redirectFor("/docs/features/prep-workspace")?.destination).toBe("/docs/features/research#prep-workspace")
  })

  it("sends legacy Teamwork Practice links to the Practice sidebar and keeps /practice/challenges on challenges", () => {
    expect(redirectFor("/research?section=practice")).toEqual({
      status: 308,
      destination: "/practice/debates?section=practice",
    })
    expect(redirectFor("/research?section=workspace&stage=practice")).toEqual({
      status: 308,
      destination: "/practice/debates?section=practice",
    })
    expect(redirectFor("/research?stage=practice")).toEqual({
      status: 308,
      destination: "/practice/debates?section=practice",
    })
    expect(redirectFor("/research?section=ai-coach&stage=practice")).toBeNull()
    expect(redirectFor("/practice/challenges")).toEqual({
      status: 308,
      destination: "/practice/debates?section=challenges",
    })
  })

  it("serves the research workspace and research agents directly", () => {
    expect(redirectFor("/research")).toBeNull()
    expect(redirectFor("/research/agents")).toBeNull()
    expect(PAGE_ROUTES.some((route) => route.pattern === "/research/agents")).toBe(true)
  })
})
