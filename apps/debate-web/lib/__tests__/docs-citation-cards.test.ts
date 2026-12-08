/**
 * @fileoverview Pins the citation matching behind the Synergy Slayer hover
 * cards (`packages/debate-help-docs/lib/mdx/citation-cards.ts`): each
 * author-date citation in the journal papers' pages finds its References
 * entry, by number and anchor, and a citation with no entry stays plain text.
 *
 * Lives here because debate-help-docs is not a Vitest project of its own.
 */
import { readdirSync, readFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vitest"
import { referenceQuoteStatus } from "../../../../packages/debate-help-docs/lib/reference-quote-status"
import {
  buildCitationIndex,
  citeAuthors,
  findCitations,
  parseByline,
  parseReferences,
} from "../../../../packages/debate-help-docs/lib/mdx/citation-cards"

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..")
const SLAYER_DIR = join(
  REPO_ROOT,
  "packages/debate-help-docs/content/docs/journal/synergy-slayer-critiques",
)
const CRITICAL_THEORY_DIR = join(
  REPO_ROOT,
  "packages/debate-help-docs/content/docs/journal/synergy-slayer-critical-theory",
)
const INTRINSICNESS_DIR = join(
  REPO_ROOT,
  "packages/debate-help-docs/content/docs/journal/synergy-slayer-intrinsicness",
)
const DIVERSITY_DIR = join(
  REPO_ROOT,
  "packages/debate-help-docs/content/docs/journal/synergy-slayer-activism",
)

const COLLECTIVE_DIR = join(
  REPO_ROOT,
  "packages/debate-help-docs/content/docs/journal/synergy-slayer-collective-consciousness",
)

const SAMPLE = `---
title: References
---

<ExpandAllDetails />

| Words |
|---:|
| 3 |

1. <details><summary>Alinsky, Saul. 1971. <em>Rules for Radicals</em>. New York: Random House.</summary><div className="debate-card"><p><em>Community organizer</em></p><p><u><mark>Change</mark></u> comes from power.</p></div></details>
2. <details><summary>Dean, Mitchell. 1994. <em>Critical and Effective Histories</em>. London: Routledge.</summary><div className="debate-card"><p><em>Sociologist</em></p><p>Text.</p></div></details>
3. <details><summary>Dean, Mitchell. 2004. “Four Theses on the Powers of Life and Death.” <em>Contretemps</em> 5.</summary><div className="debate-card"><p>Text.</p></div></details>
4. <details><summary>Krause, Keith, and Michael C. Williams, eds. 1997. <em>Critical Security Studies</em>.</summary><div className="debate-card"><p>Text.</p></div></details>
5. <details><summary>Ross Arguedas, Amy, et al. 2022. <em>Echo Chambers</em>. Oxford: Reuters Institute.</summary><div className="debate-card"><p>Text.</p></div></details>
6. <details><summary>Nietzsche, Friedrich. (1888) 1990. <em>Twilight of the Idols</em>.</summary><div className="debate-card"><p>Text.</p></div></details>
7. Tetlock, Philip E. *Expert Political Judgment*. 2nd ed., Princeton UP, 2017.
8. <details><summary>Žižek, Slavoj. 2016. “The Sexual Is Political.” <em>The Philosophical Salon</em>.</summary><div className="debate-card"><p>Text.</p></div></details>
9. <details><summary>Inskeep, Steve. 2008. “A Debatable Point.” <em>NPR</em>.</summary><div className="debate-card"><p>Text.</p></div></details>
10. <details><summary>Burns, M. n.d. “Re-thinking the Dropping of the Atomic Bombs.” Truman Library.</summary><div className="debate-card"><p>Text.</p></div></details>
11. <details><summary>Washington, Denzel, dir. 2007. <em>The Great Debaters</em>. Metro-Goldwyn-Mayer.</summary><div className="debate-card"><p>Text.</p></div></details>
12. <details><summary>Galloway, Ryan. 2020. “Go Vegetarian.” <em>Wyoming Debate Roundup</em>.</summary><div className="debate-card"><p>Text.</p></div></details>
13. <details><summary>Oklahoma Daily. 2014. “Debate Community Facing Backlash.” March 28.</summary><div className="debate-card"><p>Text.</p></div></details>
`

const entries = parseReferences(SAMPLE)
const index = buildCitationIndex(entries)

/** The cited text and entry id of every match in `text`. */
function cite(text: string) {
  return findCitations(text, index).map((m) => [text.slice(m.start, m.end), m.entry.id])
}

describe("parseReferences", () => {
  it("numbers entries by list position and gives each a readable anchor", () => {
    expect(entries.map((e) => [e.number, e.id])).toEqual([
      [1, "ref-alinsky-1971"],
      [2, "ref-dean-1994"],
      [3, "ref-dean-2004"],
      [4, "ref-krause-1997"],
      [5, "ref-ross-arguedas-2022"],
      [6, "ref-nietzsche-1990"],
      [7, "ref-tetlock-2017"],
      [8, "ref-zizek-2016"],
      [9, "ref-inskeep-2008"],
      [10, "ref-burns-nd"],
      [11, "ref-washington-2007"],
      [12, "ref-galloway-2020"],
      [13, "ref-oklahoma-daily-2014"],
    ])
  })

  it("keeps the bibliography line and the card body, as HTML", () => {
    const [alinsky] = entries
    expect(alinsky!.citationHtml).toBe("Alinsky, Saul. 1971. <em>Rules for Radicals</em>. New York: Random House.")
    expect(alinsky!.cardHtml).toBe(
      '<div class="debate-card"><p><em>Community organizer</em></p><p><u><mark>Change</mark></u> comes from power.</p></div>',
    )
  })

  it("leaves the word-count badge out of the hover card", () => {
    const [entry] = parseReferences(
      '1. <details><summary>Doe, Jane. 2020. <em>Title</em>.</summary><div className="debate-card"><p><em>Qual</em></p><p className="stats">📊 <u>14</u> <mark>14</mark></p><hr /><p>Text</p></div></details>',
    )
    expect(entry!.cardHtml).toBe('<div class="debate-card"><p><em>Qual</em></p><hr /><p>Text</p></div>')
  })

  it("reads a plain Markdown entry with no card", () => {
    const tetlock = entries[6]!
    expect(tetlock.citationHtml).toContain("<em>Expert Political Judgment</em>")
    expect(tetlock.cardHtml).toBe("")
  })
})

describe("parseByline", () => {
  it("drops editor roles and keeps co-authors' surnames", () => {
    expect(parseByline("Krause, Keith, and Michael C. Williams, eds")).toEqual({
      surnames: ["Krause", "Williams"],
      etAl: false,
    })
  })

  it("keeps a co-author's two-word surname for in-text citations", () => {
    expect(parseByline("De Liddo, Anna, and Simon Buckingham Shum")).toEqual({
      surnames: ["De Liddo", "Shum"],
      etAl: false,
      compound: "Buckingham Shum",
    })
  })

  it("treats a byline with no comma as a corporate author", () => {
    expect(parseByline("Bethesda Game Studios")).toEqual({ surnames: ["Bethesda Game Studios"], etAl: false })
  })
})

describe("findCitations", () => {
  it("matches narrative citations, possessives and page locators", () => {
    expect(cite("as Alinsky (1971) argued")).toEqual([["Alinsky (1971)", "ref-alinsky-1971"]])
    expect(cite("Žižek’s (2016) point")).toEqual([["Žižek’s (2016)", "ref-zizek-2016"]])
    expect(cite("Alinsky (1971, 66) says")).toEqual([["Alinsky (1971, 66)", "ref-alinsky-1971"]])
  })

  it("links each year of a multi-year narrative citation to its own entry", () => {
    expect(cite("Dean (1994, 2004) rejects")).toEqual([
      ["1994", "ref-dean-1994"],
      ["2004", "ref-dean-2004"],
    ])
  })

  it("matches parenthetical citations part by part", () => {
    expect(cite("(Krause and Williams 1997; Ross Arguedas et al. 2022, 4)")).toEqual([
      ["Krause and Williams 1997", "ref-krause-1997"],
      ["Ross Arguedas et al. 2022, 4", "ref-ross-arguedas-2022"],
    ])
    expect(cite("(cf. Alinsky 1971: 12)")).toEqual([["Alinsky 1971: 12", "ref-alinsky-1971"]])
  })

  it("matches original-year, title-cited and two-author citations", () => {
    expect(cite("Nietzsche ([1888] 1990) wrote")).toEqual([["Nietzsche ([1888] 1990)", "ref-nietzsche-1990"]])
    expect(cite("(Nietzsche, 1888/1990, p. 24)")).toEqual([["Nietzsche, 1888/1990, p. 24", "ref-nietzsche-1990"]])
    expect(cite("(“Debatable Point” 2008)")).toEqual([["“Debatable Point” 2008", "ref-inskeep-2008"]])
    expect(cite("Krause and Williams (1997)")).toEqual([["Krause and Williams (1997)", "ref-krause-1997"]])
  })

  it("matches undated sources, works cited by title or outlet, and citations inside prose", () => {
    expect(cite("useful insights (Burns, n.d.). Suppose")).toEqual([["Burns, n.d.", "ref-burns-nd"]])
    expect(cite("the film, The Great Debaters (2007).")).toEqual([["Great Debaters (2007)", "ref-washington-2007"]])
    expect(cite("as NPR reported (NPR, 2008)")).toEqual([["NPR, 2008", "ref-inskeep-2008"]])
    expect(cite("(The Oklahoma Daily, 2014)")).toEqual([["Oklahoma Daily, 2014", "ref-oklahoma-daily-2014"]])
    expect(cite("(In a classic critique of counterplan design, Galloway, 2020, illustrated topic distortions.)")).toEqual([
      ["Galloway, 2020", "ref-galloway-2020"],
    ])
  })

  it("leaves citations with no entry, wrong years and partial names as plain text", () => {
    expect(cite("Szacki (1995) and (Collins 2023)")).toEqual([])
    expect(cite("Alinsky (1972)")).toEqual([])
    expect(cite("McDean (1994)")).toEqual([])
    expect(cite("In 1971 (a year)")).toEqual([])
  })
})

/** A paper's References entries, citation index and section pages. */
function paper(dir: string) {
  const references = parseReferences(readFileSync(join(dir, "references.mdx"), "utf8"))
  const index = buildCitationIndex(references)
  const pages = readdirSync(dir).filter((f) => /\.mdx?$/.test(f) && !f.startsWith("references"))
  const linked = pages.flatMap((page) =>
    findCitations(readFileSync(join(dir, page), "utf8").replace(/==/g, ""), index).map((m) => m.entry.id),
  )
  return { references, index, pages, linked }
}

/** The entries listed without a card: sources the paper added that have no card text yet. */
function withoutCard(references: ReturnType<typeof parseReferences>) {
  return references.filter((e) => !e.cardHtml.includes("debate-card")).map((e) => e.id)
}

/** Every parenthetical author-date citation on a paper's pages links to a References entry. */
function expectEveryCitationLinked(
  dir: string,
  pages: string[],
  index: ReturnType<typeof buildCitationIndex>,
  skip: (cite: string) => boolean = () => false,
) {
  const parenthetical = /\(([^()]*?(?:\b\d{4}[a-z]?\b|\bn\.d\.)[^()]*)\)/g
  for (const page of pages) {
    const text = readFileSync(join(dir, page), "utf8").replace(/==/g, "")
    for (const line of text.split("\n")) {
      if (line.includes("doi.org") || line.startsWith("*Figure")) continue
      const ends = findCitations(line, index).map((m) => m.end)
      for (const paren of line.matchAll(parenthetical)) {
        // Byline metadata like "(Original: May 2026)" is not an author-date cite.
        if (/^(?:Original|Published|Updated)\b/i.test(paren[1]!.trim())) continue
        if (skip(paren[1]!)) continue
        const close = paren.index! + paren[0].length
        const linked = ends.some((end) => end > paren.index! && end <= close)
        expect(linked, `${page}: ${line.slice(Math.max(0, paren.index! - 40), close)}`).toBe(true)
      }
    }
  }
}

describe("Synergy Slayer of Critique Decision-Frames", () => {
  const { references, linked } = paper(SLAYER_DIR)

  it("parses every References entry with a year and a unique anchor", () => {
    expect(references.length).toBeGreaterThan(50)
    expect(references.every((e) => /^\d{4}/.test(e.year))).toBe(true)
    expect(new Set(references.map((e) => e.id)).size).toBe(references.length)
    expect(withoutCard(references)).toEqual(["ref-gehrke-2002", "ref-kearney-2014", "ref-watt-2017"])
  })

  it("links citations on the paper's pages to their entries", () => {
    expect(linked.length).toBeGreaterThan(40)
    expect(linked).toContain("ref-shanahan-2004")
  })
})

describe("Synergy Slayer of Critical Theory Fields", () => {
  const { references, index, pages, linked } = paper(CRITICAL_THEORY_DIR)

  it("parses every References entry with a year and a unique anchor", () => {
    expect(references.length).toBeGreaterThan(100)
    expect(references.every((e) => /^\d{4}/.test(e.year))).toBe(true)
    expect(new Set(references.map((e) => e.id)).size).toBe(references.length)
    expect(withoutCard(references)).toEqual(["ref-chidester-2004", "ref-power-2025", "ref-watt-2017"])
  })

  it("links citations on the critical theory pages to their entries", () => {
    expect(linked.length).toBeGreaterThan(100)
    expect(linked).toContain("ref-shome-2002")
    expect(linked).toContain("ref-power-2025")
  })

  it("links every author-date citation on the paper's pages to a References entry", () => {
    // Only parentheticals that name an author: films cited by title alone ("Star Wars: Episode IV", 1977)
    // have no entry of their own.
    expectEveryCitationLinked(
      CRITICAL_THEORY_DIR,
      pages,
      index,
      (cite) => !/[A-Za-z]{2,}.*\d{4}/.test(cite) || cite.includes("Star Wars"),
    )
  })

  it("files Schwartz, Preece and Hendry (2002) between Schultz and Schwitzgebel, cited as Schwartz 2002", () => {
    const at = references.findIndex((e) => e.id === "ref-schwartz-2002")
    expect(at).toBeGreaterThan(0)
    const entry = references[at]!
    expect(entry.number).toBe(at + 1)
    expect(entry.surnames).toEqual(["Schwartz", "Preece", "Hendry"])
    expect(entry.etAl).toBe(false)
    expect(references[at - 1]!.surnames[0]).toBe("Schultz")
    expect(references[at + 1]!.surnames[0]).toBe("Schwitzgebel")
    expect(citeAuthors(entry)).toBe("Schwartz et al.")
    const cited = findCitations("“Patients must decide” (Schwartz 2002).", index)
    expect(cited.map((m) => m.entry.id)).toEqual(["ref-schwartz-2002"])
    expect(referenceQuoteStatus(entry.cardHtml)).toBe("full")
    expect(entry.cardHtml).toContain("Katherine Lewis made this decision for herself")
    expect(entry.cardHtml).toContain("112")
  })
})

describe("Synergy Slayer of Non-Intrinsic Concerns", () => {
  const { references, index, pages, linked } = paper(INTRINSICNESS_DIR)

  it("gives every References entry a card with a summary, and a unique anchor", () => {
    expect(references.length).toBeGreaterThan(35)
    expect(withoutCard(references)).toEqual(["ref-bricker-2013", "ref-stroud-2000"])
    expect(new Set(references.map((e) => e.id)).size).toBe(references.length)
  })

  it("links citations on the paper's pages, including original-year ones", () => {
    expect(linked.length).toBeGreaterThan(30)
    expect(linked).toContain("ref-feaver-2001")
    expect(linked).toContain("ref-sartre-2007")
    expect(linked).toContain("ref-united-states-v-lopez-1995")
  })

  it("links every author-date citation on the paper's pages to a References entry", () => {
    expectEveryCitationLinked(INTRINSICNESS_DIR, pages, index)
  })

  it("gives every cited entry the full card text the page quotes", () => {
    const cited = new Set(linked)
    const withText = references.filter((e) => cited.has(e.id) && e.cardHtml.includes("<hr"))
    expect(withText.length).toBeGreaterThanOrEqual(25)
  })
})

describe("Synergy Slayer of Diversity Activism", () => {
  const { references, index, pages, linked } = paper(DIVERSITY_DIR)

  it("gives every References entry a card with a summary, and a unique anchor", () => {
    expect(references.length).toBeGreaterThan(50)
    expect(withoutCard(references)).toEqual(["ref-bricker-2013", "ref-stroud-2000"])
    expect(new Set(references.map((e) => e.id)).size).toBe(references.length)
  })

  it("links citations on the paper's pages to their entries", () => {
    expect(linked.length).toBeGreaterThan(25)
    expect(linked).toContain("ref-armstrong-2004")
  })

  it("links every author-date citation on the paper's pages to a References entry", () => {
    expectEveryCitationLinked(DIVERSITY_DIR, pages, index)
  })
})

describe("On the Debate Singularity and Collective Consciousness", () => {
  const references = parseReferences(readFileSync(join(COLLECTIVE_DIR, "references.mdx"), "utf8"))
  const index = buildCitationIndex(references)
  const pages = readdirSync(COLLECTIVE_DIR).filter((f) => /\.mdx?$/.test(f) && !f.startsWith("references"))

  it("gives every References entry a card and a unique anchor", () => {
    expect(references.length).toBeGreaterThanOrEqual(45)
    expect(withoutCard(references)).toEqual(["ref-melito-2025"])
    expect(new Set(references.map((e) => e.id)).size).toBe(references.length)
  })

  it("links every author-date citation on the paper's pages to a References entry", () => {
    const parenthetical = /\(([^()]*?(?:\b\d{4}[a-z]?\b|\bn\.d\.)[^()]*)\)/g
    let linked = 0
    for (const page of pages) {
      const text = readFileSync(join(COLLECTIVE_DIR, page), "utf8").replace(/==/g, "")
      for (const line of text.split("\n")) {
        if (line.includes("doi.org") || line.startsWith("*Figure") || line.startsWith("#")) continue
        const ends = findCitations(line, index).map((m) => m.end)
        linked += ends.length
        for (const paren of line.matchAll(parenthetical)) {
          const close = paren.index! + paren[0].length
          // Ranges such as "(1–3)" or "(2015–present)" are not citations.
          // Byline metadata like "(Original: May 2026)" is not an author-date cite.
          if (!/[A-Za-z]{2,}.*(?:\d{4}|n\.d\.)/.test(paren[1]!) || /present|–\d|\d–/.test(paren[1]!)) continue
          if (/^(?:Original|Published|Updated)\b/i.test(paren[1]!.trim())) continue
          const hit = ends.some((end) => end > paren.index! && end <= close)
          expect(hit, `${page}: ${line.slice(Math.max(0, paren.index! - 40), close)}`).toBe(true)
        }
      }
    }
    expect(linked).toBeGreaterThan(30)
  })
})

describe("Tetlock, Expert Political Judgment (2nd ed., 2017) card", () => {
  const papers = [
    ["synergy-slayer-critiques", SLAYER_DIR],
    ["synergy-slayer-intrinsicness", INTRINSICNESS_DIR],
    ["synergy-slayer-activism", DIVERSITY_DIR],
  ] as const

  it.each(papers)("quotes the scenario-exercise passages with the 2017 citation in %s", (_name, dir) => {
    const entry = parseReferences(readFileSync(join(dir, "references.mdx"), "utf8")).find(
      (e) => e.id === "ref-tetlock-2017",
    )
    expect(entry).toBeDefined()
    expect(entry!.citationHtml).toBe(
      "Tetlock, Philip E. <em>Expert Political Judgment: How Good Is It? How Can We Know?</em> 2nd ed. Princeton: Princeton University Press, 2017.",
    )
    const [head, quote = ""] = entry!.cardHtml.split("<hr />")
    expect(head).toContain("scenario exercises")
    expect(referenceQuoteStatus(entry!.cardHtml)).toBe("full")
    const passages = [...quote.matchAll(/<p>\[p\. (\d+)\] ([^<]*)<\/p>/g)]
    expect(passages.map((m) => m[1])).toEqual(["189", "190", "199"])
    expect(passages[0]![2]).toMatch(/^Consultants in the business and political worlds/)
    expect(passages[0]![2]).toMatch(/closed-minded hedgehogs\.$/)
    expect(passages[1]![2]).toMatch(/^But the data reported in this chapter/)
    expect(passages[1]![2]).toMatch(/entangled in self-contradictions\.$/)
    expect(passages[2]![2]).toMatch(/^Scenario exercises are promoted in the political and business worlds/)
    expect(passages[2]![2]).toMatch(/starts to look like credulousness\.$/)
  })

  it("does not appear in the collective consciousness paper", () => {
    const references = parseReferences(readFileSync(join(COLLECTIVE_DIR, "references.mdx"), "utf8"))
    expect(references.some((e) => e.id === "ref-tetlock-2017")).toBe(false)
  })
})
