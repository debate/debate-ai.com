/**
 * @fileoverview Full content viewer for research evidence cards.
 * Supports an Embiggen toggle (highlighting only, or the whole card) and
 * References-style structured cite chrome (authors yy — quals + full citation).
 */

"use client"


import { useState } from "react"
import { playUISoundEffect } from "@debate-ai/timer"
import { Card, CardContent } from "../../ui/primitives/card"
import { Button } from "../../ui/primitives/button"
import { Eye, ExternalLink, FileText } from "lucide-react"
import { SourceArticlePanel } from "./SourceArticlePanel"
import {
  MIN_HIGHLIGHTED_WORDS,
  countHighlightedWords,
  stripDuplicateHeader,
  stripAuthorFromBody,
  structureCardCite,
} from "../../lib/card-content"
import { findCardSourceUrl } from "../../lib/card-source-url"
import { describeSourceUrlStatus, type SourceUrlCheck } from "../../lib/source-url-status"
import { SourceUrlStatusIcon } from "./SourceUrlStatusIcon"
import { CardStarRating } from "./CardStarRating"
import { CardCopyMenu } from "./CardCopyMenu"

/**
 * Type definition for search result data
 */
type SearchResult = {
  /** Unique identifier */
  id: number
  /** Evidence category */
  category: string
  /** Research field/topic */
  researchField: string
  /** Argument block name */
  argBlock: string
  /** Short summary of the evidence */
  summary: string
  /** Short citation (author year) */
  cite_short: string
  /** Full citation */
  cite: string
  /** Number of times this card has been read */
  readCount: number
  /** Length of highlighted text in characters */
  highlightLength: number
  /** Total text length */
  textLength: number
  /** Word count */
  word_count: number
  /** HTML content of the card */
  html: string
  /** Tag line */
  tag: string
  /** Publication year */
  year: string
  /** Page reference */
  page: string
  /** Source URL stored at import, when the citation names one */
  sourceUrl?: string
  /** Last admin recheck of the source URL */
  urlCheck?: SourceUrlCheck
}

/**
 * Get a Tailwind color shade class based on a year string.
 * Newer years receive more prominent yellow shades.
 *
 * @param year - Two-digit year string (e.g. "24" for 2024)
 * @returns Tailwind background and text color class string
 */
const getYearShade = (year: string) => {
  const yearNum = Number.parseInt(year)
  if (!Number.isFinite(yearNum)) return "bg-yellow-50 text-yellow-500"
  if (yearNum >= 24) return "bg-yellow-500 text-yellow-950"
  if (yearNum >= 23) return "bg-yellow-400 text-yellow-900"
  if (yearNum >= 22) return "bg-yellow-300 text-yellow-800"
  if (yearNum >= 21) return "bg-yellow-200 text-yellow-700"
  if (yearNum >= 20) return "bg-yellow-100 text-yellow-600"
  return "bg-yellow-50 text-yellow-500"
}

/**
 * Props for the CardContentViewer component
 */
interface CardContentViewerProps {
  /** Currently selected research result to display, or null for empty state */
  selectedResult: SearchResult | null
  /** `"read"` is Embiggen off (whole card); any other mode is Embiggen on */
  viewMode: "read" | "highlight" | "underline"
  /** Callback to change the active view mode (the toggle flips `"highlight"` / `"read"`) */
  setViewMode: (mode: "read" | "highlight" | "underline") => void
  /** Word count of the selected card for display */
  wordCount: number
  /**
   * Offer "Open page" / "Full article" beside the card. The mobile card view
   * turns this off because it carries the full page as a tab of its own.
   */
  showSourceControls?: boolean
}

/**
 * CardContentViewer - Display full evidence card content
 *
 * Shows the complete content of a selected research card with
 * citation information, view mode controls, and formatted content.
 * Renders a short prompt when no card is selected.
 *
 * Cite chrome follows the Synergy References panel shape: authors + year tick,
 * an em-dash qualification, then the full citation and DOI/source link. The
 * regex parser in `@debate-ai/card-parser` turns Verbatim `[…]` / `{…}` dumps
 * into those fields so the panel no longer prints the raw author block.
 *
 * The stored card markup opens with its own tag heading and citation line, so
 * the header here and the body below it were showing the same two lines twice
 * — the second time in bold, as the card's own heading. The header is treated
 * as the one place those belong: {@link structureCardCite} builds the lines,
 * and {@link stripDuplicateHeader} removes the opening blocks of the body that
 * the header already says.
 *
 * When the card names a source web page ({@link findCardSourceUrl}), the header
 * offers to open it in a new tab — the button leads with a
 * {@link SourceUrlStatusIcon} saying whether the admin recheck found the link
 * working — or to pull its full text through qwksearch
 * into a {@link SourceArticlePanel} beside the card — side by side when the
 * panel is wide enough, stacked below the card when it is not. The article
 * stays open only while the selected card names the same URL, so moving to a
 * card from a different source closes it rather than fetching on every click.
 *
 * @param props - Component props
 * @param props.selectedResult - Currently selected research result, or null for empty state
 * @param props.viewMode - Current view mode controlling how card content is rendered
 * @param props.setViewMode - Callback to change the active view mode
 * @param props.wordCount - Word count of the selected card for display
 * @returns The card content viewer component
 *
 * @example
 * ```tsx
 * <CardContentViewer
 *   selectedResult={selectedCard}
 *   viewMode="read"
 *   setViewMode={setViewMode}
 *   wordCount={450}
 * />
 * ```
 */
export function CardContentViewer({
  selectedResult,
  viewMode,
  setViewMode,
  wordCount,
  showSourceControls = true,
}: CardContentViewerProps) {
  /** The source URL whose article is open beside the card, if any. */
  const [articleUrl, setArticleUrl] = useState<string | null>(null)

  // Nothing selected: a one-line prompt. The product intro that used to fill
  // this space now lives on the features page.
  if (!selectedResult) {
    return (
      <div className="flex size-full items-center justify-center p-6 text-center text-sm text-muted-foreground">
        Select a card to read it here.
      </div>
    )
  }

  const structured = structureCardCite(selectedResult.cite, selectedResult.cite_short, selectedResult.year)
  const author = structured.authors
  const year = structured.yearTick
  const authorLine = structured.who
  const citeForDedup = [structured.qualification, structured.citation].filter(Boolean).join(" — ")
  const html = stripAuthorFromBody(
    stripDuplicateHeader(selectedResult.html, [selectedResult.tag, authorLine, citeForDedup, selectedResult.cite, selectedResult.cite_short]),
    author,
  )
  const sourceUrl = showSourceControls ? findCardSourceUrl(selectedResult) : null
  const citeHref = structured.url || sourceUrl
  const showArticle = sourceUrl !== null && articleUrl === sourceUrl
  // Embiggen on shows only the highlighting; underlining stands in only for a
  // card with next to no highlighting. Embiggen off shows the whole card.
  const embiggen = viewMode !== "read"
  const contentMode = !embiggen
    ? "show-all"
    : countHighlightedWords(html) >= MIN_HIGHLIGHTED_WORDS
      ? "highlighted"
      : "underlined"

  return (
    // `size-full`, not `h-full`: the card column below is the element that
    // fills and scrolls (see test/search-layout-scrolling.test.tsx).
    <div
      className={`@container size-full overflow-hidden ${showArticle ? "grid grid-rows-2 @3xl:grid-cols-2 @3xl:grid-rows-1" : ""}`}
    >
      <div className="h-full min-h-0 overflow-y-auto p-4 max-w-full overflow-x-hidden">
        <Card>
          <CardContent className="p-6 space-y-4">
            {/* Header with tag, Copy menu, and Embiggen */}
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-lg font-semibold leading-snug">{selectedResult.tag}</h3>
              <div className="flex shrink-0 items-center gap-2">
                <CardCopyMenu
                  card={{
                    tag: selectedResult.tag,
                    cite: selectedResult.cite,
                    cite_short: selectedResult.cite_short,
                    html: selectedResult.html,
                    summary: selectedResult.summary,
                  }}
                />
                <Button
                  variant={embiggen ? "secondary" : "outline"}
                  size="sm"
                  role="switch"
                  aria-checked={embiggen}
                  className="shrink-0"
                  title={embiggen ? "Embiggen on: only the highlighting is shown" : "Embiggen off: the whole card is shown"}
                  onClick={() => {
                    playUISoundEffect("shutter")
                    setViewMode(embiggen ? "read" : "highlight")
                  }}
                >
                  <Eye className="h-4 w-4 mr-2" />
                  Embiggen {embiggen ? "on" : "off"}
                </Button>
              </div>
            </div>

            {/* References-style cite: Authors yy — quals, then full citation + DOI */}
            <div className="space-y-1.5" data-testid="structured-cite" title={`${wordCount} words`}>
              <p className="text-sm leading-snug" data-reference-byline="">
                {author && (
                  <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200">
                    {author}
                  </span>
                )}
                {year && (
                  <>
                    {" "}
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${getYearShade(year)}`}
                    >
                      {year}
                    </span>
                  </>
                )}
                {structured.qualification && (
                  <span className="text-muted-foreground">
                    {" — "}
                    {structured.qualification.replace(/\.$/, "")}.
                  </span>
                )}
              </p>
              {(structured.citation || citeHref) && (
                <p className="text-sm text-muted-foreground" data-reference-citation="">
                  {structured.citation}
                  {structured.citation && citeHref ? " " : null}
                  {citeHref && (
                    <a
                      href={citeHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="break-all underline hover:text-foreground"
                      title={citeHref}
                    >
                      {structured.linkLabel || citeHref.replace(/^https?:\/\//, "")}
                    </a>
                  )}
                </p>
              )}
              <div className="flex flex-wrap items-center gap-2 pt-1 text-xs text-muted-foreground">
                <CardStarRating cardId={selectedResult.id} />
                {sourceUrl && (
                  <>
                    <Button
                      variant="outline"
                      size="sm"
                      asChild
                      title={`${sourceUrl}\n${describeSourceUrlStatus(selectedResult.urlCheck).description}`}
                    >
                      <a href={sourceUrl} target="_blank" rel="noopener noreferrer">
                        <SourceUrlStatusIcon check={selectedResult.urlCheck} />
                        Open page
                        <ExternalLink className="h-3 w-3 opacity-60" />
                      </a>
                    </Button>
                    <Button
                      variant={showArticle ? "secondary" : "outline"}
                      size="sm"
                      aria-pressed={showArticle}
                      title="Extract the full article and citation with qwksearch and show it beside this card"
                      onClick={() => setArticleUrl(showArticle ? null : sourceUrl)}
                    >
                      <FileText className="h-4 w-4" />
                      Full article
                    </Button>
                  </>
                )}
              </div>
            </div>

            {/* Card content with view mode styling */}
            <div
              className={`prose prose-sm dark:prose-invert max-w-none editor ${contentMode}`}
              dangerouslySetInnerHTML={{ __html: html }}
            />
          </CardContent>
        </Card>
      </div>
      {showArticle && (
        <div className="min-h-0 overflow-hidden border-t @3xl:border-t-0 @3xl:border-l">
          <SourceArticlePanel url={sourceUrl} onClose={() => setArticleUrl(null)} />
        </div>
      )}
    </div>
  )
}
