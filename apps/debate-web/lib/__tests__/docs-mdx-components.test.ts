/**
 * @fileoverview Every component the help-docs MDX content renders (`<Name />`)
 * is either imported by that file or provided by `getMDXComponents()`.
 *
 * MDX compiles an unknown tag to a lookup in the components map, so a page
 * that uses a component nobody registers still builds; its Server Components
 * render then throws "Expected component `Name` to be defined" and the route
 * shows its error screen ("Minified React error #441" in production). The
 * Call for Papers page (/journal/call-for-papers) once rendered `<EditorialBoard />` after the
 * component and its registration had been removed.
 *
 * Lives here because debate-help-docs is not a Vitest project of its own.
 */
import { readdirSync, readFileSync } from "node:fs"
import { dirname, join, relative, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { getMDXComponents } from "../../../../packages/debate-help-docs/mdx-components"
import {
  BOARD_EMPTY_MESSAGE,
  EditorialBoard,
} from "../../../../packages/debate-help-docs/components/guides/editorial-board"

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..")
const CONTENT = join(REPO_ROOT, "packages/debate-help-docs/content")

const mdxFiles = readdirSync(CONTENT, { recursive: true, encoding: "utf8" })
  .filter((file) => /\.mdx?$/.test(file))
  .map((file) => join(CONTENT, file))

/** Markdown with fenced and inline code removed, where `<Name>` is just text. */
const withoutCode = (mdx: string) => mdx.replace(/```[\s\S]*?```/g, "").replace(/`[^`\n]*`/g, "")

/** Root names of the capitalised JSX tags (`<Name`, `<Name.Part`) in an MDX file. */
function componentTags(mdx: string): Set<string> {
  return new Set([...withoutCode(mdx).matchAll(/<([A-Z][A-Za-z0-9]*)[\s./>]/g)].map((m) => m[1]))
}

/** Names an MDX file's own `import … from '…'` statements bind. */
function importedNames(mdx: string): Set<string> {
  const names = new Set<string>()
  for (const [, clause] of mdx.matchAll(/^import\s+(.+?)\s+from\s+['"][^'"]+['"];?\s*$/gm)) {
    const named = clause.match(/\{([^}]*)\}/)?.[1] ?? ""
    for (const spec of named.split(",").map((s) => s.trim()).filter(Boolean)) {
      names.add(spec.split(/\s+as\s+/).pop()!)
    }
    const outside = clause.replace(/\{[^}]*\}/, "")
    for (const name of outside.match(/[A-Za-z_$][\w$]*/g) ?? []) if (name !== "as") names.add(name)
  }
  return names
}

const provided = new Set(Object.keys(getMDXComponents()))

describe("help-docs MDX components", () => {
  it("finds the About Journal page", () => {
    expect(mdxFiles.map((file) => relative(CONTENT, file))).toContain("docs/journal/index.mdx")
  })

  it.each(mdxFiles.map((file) => [relative(CONTENT, file), file]))(
    "%s renders only imported or registered components",
    (_name, file) => {
      const mdx = readFileSync(file, "utf8")
      const imported = importedNames(mdx)
      const missing = [...componentTags(mdx)].filter((tag) => !imported.has(tag) && !provided.has(tag))
      expect(missing).toEqual([])
    },
  )

  it("registers EditorialBoard, which the Call for Papers page renders", () => {
    expect(getMDXComponents().EditorialBoard).toBe(EditorialBoard)
  })
})

describe("EditorialBoard", () => {
  it("shows the empty-state message while no board is announced", () => {
    const html = renderToStaticMarkup(createElement(EditorialBoard))
    expect(html).toContain('role="status"')
    expect(html).toContain(BOARD_EMPTY_MESSAGE)
  })

  it("lists members with their role, affiliation and link", () => {
    const html = renderToStaticMarkup(
      createElement(EditorialBoard, {
        members: [
          { name: "Ada Editor", role: "Editor", affiliation: "Example University", url: "https://example.org/ada" },
          { name: "Ben Referee", role: "Associate Editor", affiliation: "Example College" },
        ],
      }),
    )
    expect(html).toContain('aria-label="Editorial board members"')
    expect(html).toContain('<a href="https://example.org/ada"')
    expect(html).toContain("Ada Editor")
    expect(html).toContain("Associate Editor")
    expect(html).toContain("Example College")
    expect(html).not.toContain(BOARD_EMPTY_MESSAGE)
  })
})
