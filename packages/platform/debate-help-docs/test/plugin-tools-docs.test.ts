/**
 * Pins the Plugin Tools & Apps Marketplace Features page: shipping API/MCP
 * auth patterns stay documented, and marketplace sections stay labeled as
 * proposed so readers do not treat aspirational routes as live product.
 */
import { readFileSync } from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vite-plus/test"

const PAGE = path.join(import.meta.dirname, "../content/docs/features/plugin-tools.mdx")
const INDEX = path.join(import.meta.dirname, "../content/docs/features/index.mdx")
const APP_UI = path.join(import.meta.dirname, "../content/docs/features/app-ui.mdx")

describe("plugin tools features page", () => {
  const source = readFileSync(PAGE, "utf8")

  it("is a Features help-guide page with the marketplace title", () => {
    expect(source).toMatch(/^title:\s*Plugin Tools & Apps Marketplace/m)
    expect(source).toContain("icon: Puzzle")
  })

  it("documents shipping auth and API surfaces", () => {
    expect(source).toContain("## Auth and API surface [#auth-and-api-surface]")
    expect(source).toContain("Authorization: Bearer dai_your_key_here")
    expect(source).toContain("/api/mcp/keys")
    expect(source).toContain("GET /api/search")
    expect(source).toContain("https://debate-ai.com/api/mcp")
    expect(source).toContain("## Building a third-party tool [#building-a-third-party-tool]")
    expect(source).toContain("## Desktop editor plugins (shipping) [#desktop-editor-plugins]")
  })

  it("uses Preview/Code chrome for the API examples", () => {
    expect(source).toContain("<PreviewCode")
    expect(source).toContain('title="Card search"')
    expect(source).toContain('title="Typed client"')
    expect(source).toContain("debate-api-client")
  })

  it("covers registering, installing, and security with proposed marketplace labels", () => {
    expect(source).toContain("## Proposed marketplace protocol [#proposed-marketplace-protocol]")
    expect(source).toContain("> **Proposed.**")
    expect(source).toContain("## Registering and publishing [#registering-and-publishing]")
    expect(source).toContain("## Installing from the marketplace [#installing-from-the-marketplace]")
    expect(source).toContain("## Permissions and security [#permissions-and-security]")
    expect(source).toContain("cards:search")
    expect(source).toMatch(/\*\*Proposed\*\* publisher flow/)
    expect(source).toMatch(/\*\*Proposed\*\* user flow/)
  })

  it("is linked from the Features intro and MCP docs", () => {
    expect(readFileSync(INDEX, "utf8")).toContain("/docs/features/plugin-tools")
    expect(readFileSync(APP_UI, "utf8")).toContain("/docs/features/plugin-tools")
  })
})
