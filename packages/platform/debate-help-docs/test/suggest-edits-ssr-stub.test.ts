/**
 * Docs suggest-edit must not pull react-reason-editor into the Worker.
 * The lazy loader branches on `import.meta.env.SSR` the same way
 * ResearchAgentEmbed does for the /doc workspace.
 */
import { readFileSync } from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vite-plus/test"

const source = readFileSync(
  path.join(import.meta.dirname, "../components/guides/suggest-edits.tsx"),
  "utf8",
)

describe("suggest-edits SSR stub", () => {
  it("drops suggest-edits-editor from the server graph via import.meta.env.SSR", () => {
    expect(source).toMatch(/import\.meta\.env\.SSR\s*\?\s*stubSuggestEditsEditor\s*:\s*loadSuggestEditsEditor/)
    expect(source).toMatch(/import\(["']\.\/suggest-edits-editor["']\)/)
    expect(source).toMatch(/stubSuggestEditsEditor/)
  })
})
