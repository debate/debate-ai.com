/**
 * Packages stubbed out of the Worker (rsc/ssr) so Cloudflare's 63.9 MiB
 * upload cap is not blown by browser-only engines. Keep the list in sync
 * with `BROWSER_ONLY_PACKAGES` in apps/debate-web/vite.config.ts.
 */
import { readFileSync } from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vite-plus/test"

const viteConfig = readFileSync(
  path.join(import.meta.dirname, "../../../vite.config.ts"),
  "utf8",
)

describe("BROWSER_ONLY_PACKAGES", () => {
  it("stubs react-reason-editor and html-to-docx out of the Worker", () => {
    expect(viteConfig).toMatch(/"react-reason-editor"/)
    expect(viteConfig).toMatch(/"react-reason-editor-sidebar"/)
    expect(viteConfig).toMatch(/"html-to-docx"/)
    expect(viteConfig).toMatch(/serverStubsBrowserOnlyPackages/)
  })

  it("drops Shiki TextMate grammar chunks from the Worker upload", () => {
    expect(viteConfig).toMatch(/serverDropsShikiLangChunks/)
    expect(viteConfig).toMatch(/isShikiGrammarChunkCode/)
  })
})
