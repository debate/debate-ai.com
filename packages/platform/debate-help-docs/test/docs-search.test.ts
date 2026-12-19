/**
 * Docs search used to export the whole ZBSearch database (`staticGET`) and
 * query it in the browser. The dialog now asks `GET ?query=` so a keystroke
 * does not wait on a multi-megabyte index download.
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vite-plus/test"
import { withBasePath, withDevBasePath } from "../lib/fumadocs/base-path"

const ROOT = join(import.meta.dirname, "..")
const REPO = join(ROOT, "../../..")

function read(rel: string) {
  return readFileSync(join(ROOT, rel), "utf8")
}

describe("docs search routes", () => {
  it("serves query results from createFromSource GET, not a static index dump", () => {
    const user = read("routes/search-route.ts")
    const dev = read("routes/dev-search-route.ts")
    for (const source of [user, dev]) {
      expect(source).toContain("createFromSource")
      expect(source).toMatch(/export const \{ GET \} = createFromSource/)
      expect(source).not.toContain("staticGET")
      expect(source).not.toContain("revalidate")
    }
    expect(user).toContain("createFromSource(source)")
    expect(dev).toContain("createFromSource(devSource)")
  })

  it("mounts the same GET handlers without pinning a forever static cache", () => {
    const user = readFileSync(join(REPO, "apps/debate-web/app/docs/api/docs-search/route.ts"), "utf8")
    const dev = readFileSync(join(REPO, "apps/debate-web/app/docs/dev/api/search/route.ts"), "utf8")
    expect(user).toContain('@debate-ai/help-docs/routes/search-route')
    expect(dev).toContain('@debate-ai/help-docs/routes/dev-search-route')
    expect(user).not.toContain("revalidate")
    expect(dev).not.toContain("revalidate")
  })
})

describe("docs search dialog", () => {
  it("queries the search API instead of downloading a static index", () => {
    const dialog = read("components/fumadocs/layout/search.tsx")
    expect(dialog).toContain("type: 'fetch'")
    expect(dialog).toContain("api:")
    expect(dialog).not.toMatch(/type:\s*'static'/)
    expect(dialog).not.toMatch(/\bfrom:/)
    expect(dialog).toContain("withBasePath('/api/docs-search')")
    expect(dialog).toContain("withDevBasePath('/api/search')")
  })

  it("keeps the user and developer search URLs on their own sites", () => {
    expect(withBasePath("/api/docs-search")).toBe("/docs/api/docs-search")
    expect(withDevBasePath("/api/search")).toBe("/docs/dev/api/search")
  })
})
