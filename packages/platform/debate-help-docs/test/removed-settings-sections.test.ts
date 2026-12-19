/**
 * Settings → General no longer has **Saved to your account** (counts, Recent
 * work, More saved work, Tool data exports, Manage) or **Account sync**: PR
 * #2542 removed them. Feature pages and dev notes written before that still
 * sent readers there ("Settings → More saved work → … → **Manage**"). This
 * fails when a page names one of those sections as a place to go.
 *
 * Exempt: the changelog (`features/history.mdx`), which records what shipped
 * at the time, and sentences saying a section is no longer there.
 */
import { readdirSync, readFileSync, statSync } from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vite-plus/test"

const ROOT = path.join(import.meta.dirname, "..")
const DIRS = ["content/docs/features", "dev-docs"]
const EXEMPT_FILES = new Set(["content/docs/features/history.mdx"])

/** Phrases that only make sense while the removed sections exist. */
export const REMOVED_SECTION_PATTERNS: readonly RegExp[] = [
  /More saved work/i,
  /Saved to your account\**\s*→/i,
  /Tool data\**\s*→/i,
  /Settings\s*→\s*(General\s*→\s*)?\**(Recent work|Account sync|Tool data)\b/i,
]

/**
 * A sentence that says the section is gone ("Settings no longer lists …").
 * Deliberately not plain "removed", which the stale passages use for records
 * ("it may have been removed").
 */
const DESCRIBES_REMOVAL = /\bno longer\b/i

export function findRemovedSectionReferences(source: string): { line: number; text: string }[] {
  const hits: { line: number; text: string }[] = []
  const lines = source.split("\n")
  lines.forEach((text, index) => {
    const previous = lines[index - 1] ?? ""
    const next = lines[index + 1] ?? ""
    // A phrase wrapped onto the next line ("…Saved to your account\n→ Manage")
    // belongs to this line; one wholly on the next line is that line's hit.
    const joined = `${text} ${next}`
    if (DESCRIBES_REMOVAL.test(`${previous} ${joined}`)) return
    const matches = (pattern: RegExp) => pattern.test(text) || (pattern.test(joined) && !pattern.test(next))
    if (REMOVED_SECTION_PATTERNS.some(matches)) hits.push({ line: index + 1, text: text.trim() })
  })
  return hits
}

function docFiles(dir: string): string[] {
  const out: string[] = []
  for (const name of readdirSync(path.join(ROOT, dir))) {
    const rel = `${dir}/${name}`
    if (statSync(path.join(ROOT, rel)).isDirectory()) out.push(...docFiles(rel))
    else if (/\.mdx?$/.test(name)) out.push(rel)
  }
  return out
}

describe("findRemovedSectionReferences", () => {
  it("flags directions into the removed sections, including across a line wrap", () => {
    expect(findRemovedSectionReferences("A chart opened from Settings → More saved work → Outcome charts")).toHaveLength(1)
    expect(findRemovedSectionReferences("- A drill set opened from Settings → Saved to your account → **Manage** is")).toHaveLength(1)
    expect(findRemovedSectionReferences("Settings → Saved to your account\n→ Tool data → **Manage** links each")).toHaveLength(2)
    expect(findRemovedSectionReferences("Settings → Recent work lists it")).toHaveLength(1)
  })

  it("leaves plain storage wording and notes about the removal alone", () => {
    expect(findRemovedSectionReferences("Signed in, your verdicts are saved to your account and appear")).toEqual([])
    expect(findRemovedSectionReferences('"Saved to your account: word-count rounds."')).toEqual([])
    expect(findRemovedSectionReferences("Settings no longer mounts **Saved to your account** (counts, Recent work, More")).toEqual([])
  })
})

describe("help docs", () => {
  const files = DIRS.flatMap(docFiles).filter((file) => !EXEMPT_FILES.has(file))

  it("scans the feature pages and dev notes", () => {
    expect(files.length).toBeGreaterThan(20)
  })

  it.each(files)("%s does not send readers to a removed Settings section", (file) => {
    const hits = findRemovedSectionReferences(readFileSync(path.join(ROOT, file), "utf8"))
    expect(hits.map((hit) => `${file}:${hit.line} ${hit.text}`)).toEqual([])
  })
})
