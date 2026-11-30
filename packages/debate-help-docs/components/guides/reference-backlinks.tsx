/**
 * @file reference-backlinks.tsx
 * @description The "Cited in" line at the end of a References entry: a link
 * to every page that cites the entry, and to each citation on that page.
 *
 * Injected by `lib/mdx/rehype-citation-cards.ts` into each cited entry of a
 * References page; the pages and their citation anchors come from scanning
 * the paper's pages at build time (`lib/mdx/citation-backlinks.ts`), never
 * from a hand-kept list. A page cited once links straight to the citation
 * (`§3`); a page cited several times links its first citation and numbers
 * each one (`§7 (1, 2, 3)`). Plain anchors, so it works in reading mode and
 * with scripting off.
 */
import type { PageBacklinks } from "../../lib/mdx/citation-backlinks"

/** The `pages` attribute, parsed; anything malformed or empty reads as no pages. */
export function parseBacklinkPages(pages: string | PageBacklinks[] | undefined): PageBacklinks[] {
  let parsed: unknown = pages
  if (typeof pages === "string") {
    try {
      parsed = JSON.parse(pages)
    } catch {
      return []
    }
  }
  if (!Array.isArray(parsed)) return []
  return parsed.filter(
    (page): page is PageBacklinks =>
      !!page && typeof page.url === "string" && Array.isArray(page.anchors) && page.anchors.length > 0,
  )
}

export function ReferenceBacklinks({ pages }: { pages?: string | PageBacklinks[] }) {
  const list = parseBacklinkPages(pages)
  if (list.length === 0) return null
  return (
    <p className="reference-backlinks" data-reference-backlinks="">
      <span className="reference-backlinks-label">Cited in:</span>{" "}
      {list.map((page, i) => (
        <span key={page.url} className="reference-backlinks-page">
          {i > 0 ? <span aria-hidden="true">{" · "}</span> : null}
          <a href={`${page.url}#${page.anchors[0]}`} title={page.title}>
            {page.label}
          </a>
          {page.anchors.length > 1 ? (
            <>
              {" ("}
              {page.anchors.map((anchor, n) => (
                <span key={anchor}>
                  {n > 0 ? ", " : null}
                  <a href={`${page.url}#${anchor}`} aria-label={`${page.title}, citation ${n + 1}`}>
                    {n + 1}
                  </a>
                </span>
              ))}
              {")"}
            </>
          ) : null}
        </span>
      ))}
    </p>
  )
}
