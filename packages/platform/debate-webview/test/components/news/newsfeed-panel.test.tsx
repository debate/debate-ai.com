/** @vitest-environment jsdom */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import { NewsfeedPanel } from "../../../src/components/news/NewsfeedPanel"
import { cleanup, flush, installDomShims, mockFetch, mount } from "../../helpers/dom"

beforeAll(installDomShims)
beforeEach(() => {
  vi.restoreAllMocks()
})
afterEach(cleanup)

describe("NewsfeedPanel", () => {
  it("renders format groups with files and full debates, newest labels intact", async () => {
    mockFetch([
      {
        match: "/api/news/feed",
        respond: {
          since: Date.parse("2026-09-06T00:00:00.000Z"),
          formats: [
            {
              id: "policy",
              label: "HS Policy",
              items: [
                {
                  kind: "debate",
                  id: "debate-1",
                  format: "policy",
                  title: "Greenhill AB vs MBA CD",
                  body: "Glenbrooks · Round 1 · HS Policy 2026-27",
                  timestamp: Date.parse("2026-11-20T00:00:00.000Z"),
                  href: "/@greenhill",
                  aff: { school: "Greenhill", team: "AB", cardCount: 20 },
                  neg: { school: "MBA", team: "CD", cardCount: 18 },
                },
                {
                  kind: "file",
                  id: "file-1",
                  format: "policy",
                  title: "2NC.docx",
                  body: "Greenhill AB · HS Policy 2026-27 · 15 cards · Neg",
                  timestamp: Date.parse("2026-11-10T00:00:00.000Z"),
                  href: "/@greenhill",
                },
              ],
            },
          ],
        },
      },
    ])
    mount(<NewsfeedPanel />)
    await flush()
    expect(document.querySelector('[data-testid="newsfeed"]')).not.toBeNull()
    expect(document.querySelector('[data-testid="newsfeed-format-policy"]')?.textContent).toContain("HS Policy")
    expect(document.querySelector('[data-testid="newsfeed-item-debate"]')?.textContent).toContain("Greenhill AB vs MBA CD")
    expect(document.querySelector('[data-testid="newsfeed-item-file"]')?.textContent).toContain("2NC.docx")
  })

  it("shows an empty state when the feed has nothing", async () => {
    mockFetch([{ match: "/api/news/feed", respond: { since: 0, formats: [] } }])
    mount(<NewsfeedPanel />)
    await flush()
    expect(document.querySelector('[data-testid="newsfeed-empty"]')).not.toBeNull()
  })
})
