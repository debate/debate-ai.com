/**
 * @fileoverview The Terms of Service and the Privacy Policy are two pages,
 * `/legal/terms` and `/legal/privacy`. They used to be one page at
 * `/legal/privacy`; the bare `/legal` prefix and the short `/terms` and
 * `/privacy` addresses redirect to the right one. Resolved through vinext's
 * own config matchers against the real `next.config.mjs`.
 */
import { describe, expect, it } from "vite-plus/test"
import { matchRedirect, requestContextFromRequest } from "vinext/config/config-matchers"
import { RESERVED_USERNAMES } from "@debate-ai/reason-docs/lib/reason-docs/personal-doc-paths"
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

describe("legal page redirects", () => {
  it("sends the bare /legal prefix and /terms to the Terms of Service", () => {
    expect(redirectFor("/legal")).toEqual({ status: 308, destination: "/legal/terms" })
    expect(redirectFor("/terms")).toEqual({ status: 308, destination: "/legal/terms" })
  })

  it("sends /privacy to the Privacy Policy", () => {
    expect(redirectFor("/privacy")).toEqual({ status: 308, destination: "/legal/privacy" })
  })

  it("serves /legal/terms and /legal/privacy directly, with no redirect", () => {
    expect(redirectFor("/legal/terms")).toBeNull()
    expect(redirectFor("/legal/privacy")).toBeNull()
  })

  it("only claims words no profile can use", () => {
    expect(RESERVED_USERNAMES.has("terms")).toBe(true)
    expect(RESERVED_USERNAMES.has("privacy")).toBe(true)
    expect(RESERVED_USERNAMES.has("legal")).toBe(true)
  })
})

describe("the two legal pages", () => {
  it("each have a route in the host route table", () => {
    const patterns = PAGE_ROUTES.map((route) => route.pattern)
    expect(patterns).toContain("/legal/terms")
    expect(patterns).toContain("/legal/privacy")
  })

  it("each have their own title and description", async () => {
    const terms = (await import("../../app/legal/terms/page")).metadata
    const privacy = (await import("../../app/legal/privacy/page")).metadata
    expect(terms.title).toBe("Debate AI Terms of Service & AI Ethical Use Policy")
    expect(terms.description).toBe("Terms of Service & AI Ethical Use Policy for Debate AI")
    expect(privacy.title).toBe("Debate AI Privacy Policy")
    expect(privacy.description).toBe("Privacy Policy for Debate AI")
  })
})
