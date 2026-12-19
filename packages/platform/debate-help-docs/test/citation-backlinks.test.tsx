import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { createProcessor } from "@mdx-js/mdx"
import remarkGfm from "remark-gfm"
import remarkMath from "remark-math"
import { remarkDebateHighlight } from "../lib/mdx/remark-debate-highlight"
import { afterEach, describe, expect, it } from "vite-plus/test"
import { buildCitationIndex, parseReferences } from "../lib/mdx/citation-cards"
import { backlinkLabel, buildBacklinks, orderedPageFiles, splitFrontmatter } from "../lib/mdx/citation-backlinks"
import { citationAnchorId, collectCitations, linkCitations, type HastNode } from "../lib/mdx/citation-links"
import { BACKLINKS_COMPONENT, rehypeCitationCards, type CitationCollection } from "../lib/mdx/rehype-citation-cards"
import { CitationCard } from "../components/guides/citation-card"
import { TooltipProvider } from "../components/ui/tooltip"
import { ReferenceBacklinks, parseBacklinkPages } from "../components/guides/reference-backlinks"

const REFERENCES = `---
title: References
---

1. <details><summary>Dean, Jodi. 1994. “Quoted Work.” <em>Journal</em>.</summary><div className="debate-card"><p>Card.</p></div></details>
2. <details><summary>Shanahan, Daniel. 1993. “Other Work.” <em>Journal</em>.</summary><div className="debate-card"><p>Card.</p></div></details>
3. <details><summary>Unused, Una. 2001. “Never Cited.” <em>Journal</em>.</summary><div className="debate-card"><p>Card.</p></div></details>
`

const index = buildCitationIndex(parseReferences(REFERENCES))
const entries = parseReferences(REFERENCES)
const DEAN = entries[0]!.id
const SHANAHAN = entries[1]!.id
const UNUSED = entries[2]!.id

const dirs: string[] = []
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** A temp `journal/<paper>/` folder with the given files. */
function paper(files: Record<string, string>, name = "paper-one") {
  const root = mkdtempSync(path.join(tmpdir(), "backlinks-"))
  dirs.push(root)
  const dir = path.join(root, "journal", name)
  mkdirSync(dir, { recursive: true })
  writeFileSync(path.join(dir, "references.mdx"), REFERENCES)
  for (const [file, source] of Object.entries(files)) writeFileSync(path.join(dir, file), source)
  return { dir, collection: { dir: `journal/${name}/`, references: "references.mdx" } satisfies CitationCollection }
}

const page = (title: string, body: string) => `---\ntitle: "${title}"\n---\n\n${body}\n`

/** The tree a page ends with after the full plugin, whichever page it is. */
function processed(dir: string, collection: CitationCollection, file: string): HastNode {
  let tree: HastNode = { type: "root" }
  const full = path.join(dir, file)
  const { body } = splitFrontmatter(readFileSync(full, "utf8"))
  createProcessor({
    format: "mdx",
    remarkPlugins: [remarkGfm, [remarkMath, { singleDollarTextMath: false }], remarkDebateHighlight],
    rehypePlugins: [[rehypeCitationCards, { collections: [collection] }], () => (t: HastNode) => void (tree = t)],
  }).processSync({ path: full, value: body })
  return tree
}

function find(node: HastNode, match: (n: HastNode) => boolean, out: HastNode[] = []): HastNode[] {
  if (match(node)) out.push(node)
  for (const child of node.children ?? []) find(child, match, out)
  return out
}

const attr = (node: HastNode, name: string) => node.attributes?.find((a) => a.name === name)?.value

describe("citation anchors", () => {
  const tree = (): HastNode => ({
    type: "root",
    children: [
      { type: "element", tagName: "h2", children: [{ type: "text", value: "Dean (1994) in a heading" }] },
      { type: "element", tagName: "p", children: [{ type: "text", value: "First Dean (1994) and Shanahan (1993), then (Dean 1994, 5)." }] },
      { type: "element", tagName: "p", children: [{ type: "element", tagName: "a", children: [{ type: "text", value: "Dean (1994)" }] }] },
    ],
  })

  it("numbers each entry's citations in document order", () => {
    const root = tree()
    linkCitations(root, index, "/journal/p/references")
    expect(collectCitations(root)).toEqual([
      { entryId: DEAN, anchor: citationAnchorId(DEAN, 1) },
      { entryId: SHANAHAN, anchor: citationAnchorId(SHANAHAN, 1) },
      { entryId: DEAN, anchor: citationAnchorId(DEAN, 2) },
    ])
  })

  it("is the same on every run and skips headings and links", () => {
    const a = tree()
    const b = tree()
    linkCitations(a, index, "/x")
    linkCitations(b, index, "/x")
    expect(collectCitations(a)).toEqual(collectCitations(b))
    expect(collectCitations(a)).toHaveLength(3)
  })

  it("builds ids from the entry id", () => {
    expect(citationAnchorId("ref-shanahan-1993", 2)).toBe("cite-shanahan-1993-2")
  })
})

describe("frontmatter and labels", () => {
  it("reads quoted and plain titles", () => {
    expect(splitFrontmatter('---\ntitle: "3. A \\"Quoted\\" Title"\n---\nbody').title).toBe('3. A "Quoted" Title')
    expect(splitFrontmatter("---\ntitle: Plain Title\n---\nbody")).toEqual({ title: "Plain Title", body: "body" })
    expect(splitFrontmatter("no frontmatter")).toEqual({ body: "no frontmatter" })
  })

  it("labels numbered pages by section and others by title", () => {
    expect(backlinkLabel("3. The Nirvana Fallacy")).toBe("§3")
    expect(backlinkLabel("Conclusion")).toBe("Conclusion")
    expect(backlinkLabel("A very long page title that keeps going and going")).toMatch(/…$/)
  })
})

describe("buildBacklinks", () => {
  it("lists every page and citation, in meta order, and omits uncited entries", () => {
    const { dir } = paper({
      "meta.json": JSON.stringify({ pages: ["index", "---Part II---", "02-b", "01-a"] }),
      "index.mdx": page("Intro", "No citations here."),
      "01-a.mdx": page("1. Alpha", "Dean (1994) says so. Later (Dean 1994) again."),
      "02-b.mdx": page("2. Beta", "- Shanahan (1993)\n- Dean (1994)"),
    })
    const links = buildBacklinks(dir, "references.mdx", "/journal/paper-one", index, "/journal/paper-one/references")
    expect([...links.keys()].sort()).toEqual([DEAN, SHANAHAN].sort())
    expect(links.has(UNUSED)).toBe(false)
    expect(links.get(DEAN)).toEqual([
      { url: "/journal/paper-one/02-b", label: "§2", title: "2. Beta", anchors: [citationAnchorId(DEAN, 1)] },
      {
        url: "/journal/paper-one/01-a",
        label: "§1",
        title: "1. Alpha",
        anchors: [citationAnchorId(DEAN, 1), citationAnchorId(DEAN, 2)],
      },
    ])
  })

  it("links the folder index page to the folder URL", () => {
    const { dir } = paper({ "index.mdx": page("Intro", "See Shanahan (1993).") })
    const links = buildBacklinks(dir, "references.mdx", "/journal/paper-one", index, "/journal/paper-one/references")
    expect(links.get(SHANAHAN)?.[0]?.url).toBe("/journal/paper-one")
  })

  it("lists unlisted pages after the listed ones, by name, and never the References page", () => {
    const { dir } = paper({
      "meta.json": JSON.stringify({ pages: ["b"] }),
      "a.mdx": page("A", "x"),
      "b.mdx": page("B", "x"),
      "c.md": page("C", "x"),
    })
    expect(orderedPageFiles(dir, "references.mdx")).toEqual(["b.mdx", "a.mdx", "c.md"])
  })

  it("returns nothing for a paper that cites nothing", () => {
    const { dir } = paper({ "a.mdx": page("A", "No citations.") })
    expect(buildBacklinks(dir, "references.mdx", "/j/p", index, "/j/p/references").size).toBe(0)
  })
})

describe("rehypeCitationCards with back-links", () => {
  const files = {
    "01-a.mdx": page("1. Alpha", "Dean (1994), then Shanahan (1993), then Dean (1994) again."),
    "02-b.mdx": page("2. Beta", "(Dean 1994, 66)"),
  }

  it("gives citations ids that the References back-links point at", () => {
    const { dir, collection } = paper(files)
    const refs = processed(dir, collection, "references.mdx")
    const lists = find(refs, (n) => n.name === BACKLINKS_COMPONENT)
    expect(lists).toHaveLength(2)

    const targets = lists.flatMap((node) => JSON.parse(attr(node, "pages")!) as { url: string; anchors: string[] }[])
    for (const { url, anchors } of targets) {
      const file = path.basename(url) + ".mdx"
      const ids = find(processed(dir, collection, file), (n) => n.name === "CitationCard").map((n) => attr(n, "id"))
      for (const anchor of anchors) expect(ids).toContain(anchor)
    }
  })

  it("renders no back-links for an uncited entry", () => {
    const { dir, collection } = paper(files)
    const refs = processed(dir, collection, "references.mdx")
    const items = find(refs, (n) => n.tagName === "li")
    expect(items).toHaveLength(3)
    const withLists = items.map((li) => find(li, (n) => n.name === BACKLINKS_COMPONENT).length)
    expect(withLists).toEqual([1, 1, 0])
  })

  it("agrees with the page when a highlight splits the citation's text", () => {
    const { dir, collection } = paper({ "01-a.mdx": page("1. Alpha", "As ==Dean== 1994 notes (==Dean== 1994) and Shanahan (1993).") })
    const ids = find(processed(dir, collection, "01-a.mdx"), (n) => n.name === "CitationCard").map((n) => attr(n, "id"))
    const links = buildBacklinks(dir, "references.mdx", "/j/p", index, "/j/p/references")
    expect([...links.values()].flatMap((pages) => pages.flatMap((p) => p.anchors)).sort()).toEqual([...ids].sort())
  })

  it("works for any folder registered, as a new paper would be", () => {
    const { dir, collection } = paper(files, "synergy-slayer-brand-new")
    const refs = processed(dir, collection, "references.mdx")
    expect(find(refs, (n) => n.name === BACKLINKS_COMPONENT)).toHaveLength(2)
  })
})

describe("CitationCard anchor", () => {
  it("puts the citation's anchor id on its link", () => {
    const html = renderToStaticMarkup(
      createElement(
        TooltipProvider,
        null,
        createElement(CitationCard, { id: "cite-dean-1994-2", href: "/j/p/references#ref-dean-1994", number: "1", citation: "Dean" }, "Dean (1994)"),
      ),
    )
    expect(html).toContain('id="cite-dean-1994-2"')
    expect(html).toContain('href="/j/p/references#ref-dean-1994"')
  })
})

describe("ReferenceBacklinks", () => {
  const pages = [
    { url: "/journal/p/03-x", label: "§3", title: "3. X", anchors: ["cite-dean-1994-1"] },
    { url: "/journal/p/07-y", label: "§7", title: "7. Y", anchors: ["cite-dean-1994-1", "cite-dean-1994-2"] },
  ]
  const render = (value: unknown) => renderToStaticMarkup(createElement(ReferenceBacklinks, { pages: value as string }))

  it("is an icon button linking to the first citation, with a label, and no 'Cited in:' text", () => {
    const html = render(JSON.stringify(pages))
    expect(html).not.toContain("Cited in:")
    expect(html).toMatch(/<a [^>]*href="\/journal\/p\/03-x#cite-dean-1994-1"/)
    expect(html).toContain('aria-label="Jump to where this is cited: 3. X"')
    expect(html).toContain("<svg")
    expect(html.replace(/<svg[\s\S]*?<\/svg>/g, "").replace(/<[^>]+>/g, "")).toBe("")
  })

  it("keeps the other places reachable from a menu on the same control", () => {
    const html = render(JSON.stringify(pages))
    expect(html).toContain("data-reference-backlinks-menu")
    expect(html).toContain('aria-label="All 3 places this is cited"')
  })

  it("has no menu when the entry is cited in one place", () => {
    const html = render(JSON.stringify(pages.slice(0, 1)))
    expect(html).toContain('href="/journal/p/03-x#cite-dean-1994-1"')
    expect(html).not.toContain("data-reference-backlinks-menu")
  })

  it("renders nothing when there are no pages or the data is bad", () => {
    for (const bad of [undefined, "", "not json", "[]", "{}", JSON.stringify([{ url: "/x", anchors: [] }])]) {
      expect(render(bad)).toBe("")
    }
    expect(parseBacklinkPages(JSON.stringify(pages))).toHaveLength(2)
  })
})

describe("the data each References entry carries for the panel", () => {
  it("puts the sort surname, authors, year and number on each list item, and they survive compilation", () => {
    const { dir, collection } = paper({ "01-a.mdx": page("1. Alpha", "Dean (1994).") })
    const refs = processed(dir, collection, "references.mdx")
    const items = find(refs, (n) => n.tagName === "li")
    expect(items.map((li) => li.properties)).toMatchObject([
      { id: DEAN, dataReferenceNumber: "1", dataReferenceSurname: "Dean", dataReferenceAuthors: "Dean", dataReferenceYear: "1994", dataReferenceSpoken: "Dean 94" },
      { id: SHANAHAN, dataReferenceNumber: "2", dataReferenceSurname: "Shanahan", dataReferenceYear: "1993" },
      { id: UNUSED, dataReferenceNumber: "3", dataReferenceSurname: "Unused" },
    ])
    const full = path.join(dir, "references.mdx")
    const code = String(
      createProcessor({
        format: "mdx",
        remarkPlugins: [remarkGfm],
        rehypePlugins: [[rehypeCitationCards, { collections: [collection] }]],
      }).processSync({ path: full, value: splitFrontmatter(readFileSync(full, "utf8")).body }),
    )
    expect(code).toContain('"data-reference-surname": "Dean"')
    expect(code).toContain('"data-reference-year": "1994"')
  })

  it("compiles journal-mdx sources as the journal collection", () => {
    // Disk sources live in journal-mdx/{paper}/; collections stay journal/{paper}/.
    const root = mkdtempSync(path.join(tmpdir(), "backlinks-"))
    dirs.push(root)
    const dir = path.join(root, "journal-mdx", "paper-one")
    mkdirSync(dir, { recursive: true })
    writeFileSync(path.join(dir, "references.mdx"), REFERENCES)
    writeFileSync(path.join(dir, "01-a.mdx"), page("1. Alpha", "Dean (1994)."))
    const collection = { dir: "journal/paper-one/", references: "references.mdx" } satisfies CitationCollection
    const ids = find(processed(dir, collection, "01-a.mdx"), (n) => n.name === "CitationCard").map((n) => attr(n, "id"))
    expect(ids).toContain(citationAnchorId(DEAN, 1))
    const items = find(processed(dir, collection, "references.mdx"), (n) => n.tagName === "li")
    expect(items[0]?.properties).toMatchObject({ id: DEAN, dataReferenceSurname: "Dean" })
  })
})

describe("the button's place in a References entry", () => {
  it("comes before the author's citation text, inside the summary", () => {
    const { dir, collection } = paper({ "01-a.mdx": page("1. Alpha", "Dean (1994), then Shanahan (1993).") })
    const refs = processed(dir, collection, "references.mdx")
    const [dean] = find(refs, (n) => n.tagName === "li")
    const summary = find(dean!, (n) => n.name === "summary")[0]!
    const children = summary.children ?? []
    expect(children[0]?.name).toBe(BACKLINKS_COMPONENT)
    const firstText = children.findIndex((n) => n.type === "text" && /Dean, Jodi/.test(n.value ?? ""))
    expect(firstText).toBeGreaterThan(0)
    const [pagesAttr] = JSON.parse(attr(children[0]!, "pages")!) as { url: string; anchors: string[] }[]
    expect(pagesAttr!.url).toBe("/journal/paper-one/01-a")
    expect(pagesAttr!.anchors[0]).toBe(citationAnchorId(DEAN, 1))
  })

  it("is absent from an uncited entry", () => {
    const { dir, collection } = paper({ "01-a.mdx": page("1. Alpha", "Dean (1994).") })
    const refs = processed(dir, collection, "references.mdx")
    const unused = find(refs, (n) => n.tagName === "li")[2]!
    expect(find(unused, (n) => n.name === BACKLINKS_COMPONENT)).toHaveLength(0)
  })
})

describe("the journal's papers", () => {
  const journal = path.join(import.meta.dirname, "../journal-mdx")
  const papers = readdirSync(journal, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(path.join(journal, d.name, "references.mdx")))
    .map((d) => d.name)

  it.each(papers)("%s: every back-link lands on a citation of its page", { timeout: 30_000 }, (name) => {
    const dir = path.join(journal, name)
    const collection = { dir: `journal/${name}/`, references: "references.mdx" }
    const refs = processed(dir, collection, "references.mdx")
    const lists = find(refs, (n) => n.name === BACKLINKS_COMPONENT)
    const cited = lists.flatMap((n) => JSON.parse(attr(n, "pages")!) as { url: string; anchors: string[] }[])
    const idsByUrl = new Map<string, Set<string>>()
    for (const { url, anchors } of cited) {
      if (!idsByUrl.has(url)) {
        const slug = url.split("/").slice(3).join("/")
        const file = [`${slug}.mdx`, `${slug}.md`, "index.mdx"].find((f) => slug !== "" || f === "index.mdx")
        const resolved = [file!, `${slug}.md`].find((f) => existsSync(path.join(dir, f))) ?? "index.mdx"
        idsByUrl.set(
          url,
          new Set(find(processed(dir, collection, resolved), (n) => n.name === "CitationCard").map((n) => attr(n, "id")!)),
        )
      }
      for (const anchor of anchors) expect(idsByUrl.get(url)!.has(anchor), `${url}#${anchor}`).toBe(true)
    }
  })

  it.each(papers)("%s: every citation on every page is back-linked from its entry", { timeout: 30_000 }, (name) => {
    const dir = path.join(journal, name)
    const collection = { dir: `journal/${name}/`, references: "references.mdx" }
    const entries = parseReferences(readFileSync(path.join(dir, "references.mdx"), "utf8"))
    const links = buildBacklinks(dir, "references.mdx", `/journal/${name}`, buildCitationIndex(entries), `/journal/${name}/references`)
    const listed = new Set([...links.values()].flatMap((pages) => pages.flatMap((p) => p.anchors.map((a) => `${p.url}#${a}`))))
    let onPages = 0
    for (const file of orderedPageFiles(dir, "references.mdx")) {
      const slug = file.replace(/\.mdx?$/, "").replace(/(^|\/)index$/, "")
      for (const node of find(processed(dir, collection, file), (n) => n.name === "CitationCard")) {
        onPages++
        expect(listed.has(`/journal/${name}${slug ? `/${slug}` : ""}#${attr(node, "id")}`), `${file} ${attr(node, "id")}`).toBe(true)
      }
    }
    expect(listed.size).toBe(onPages)
  })
})
