/**
 * @fileoverview Full content viewer for research evidence cards.
 *
 * Desktop / selected-cite (`layout="page"`) is a fumadocs MDX article body when
 * the host has registered {@link getSharedCitesPageTools}.Viewer (same
 * `@fumadocs/mdx-remote` path as Synergy). Title + page-tool toolbar are owned
 * by the registered Toolbar (DocsPageHeader + HeaderToolbar) in
 * {@link DesktopLayout}; this pane keeps the structured cite and MDX body.
 * Without a registered viewer (tests / unbound hosts), the body falls back to
 * sanitized HTML. Mobile (`layout="card"`, default) keeps a compact header with
 * Embiggen and {@link CardCopyMenu} for the quote tab when MDX tools are unbound.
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
import { cardHtmlToMarkdown } from "../../lib/card-copy-format"
import { htmlToPlainText } from "../../lib/card-ai-analysis"
import { findCardSourceUrl } from "../../lib/card-source-url"
import { describeSourceUrlStatus, type SourceUrlCheck } from "../../lib/source-url-status"
import { SourceUrlStatusIcon } from "./SourceUrlStatusIcon"
import { CardStarRating } from "./CardStarRating"
import { CardCopyMenu } from "./CardCopyMenu"
import {
  getSharedCitesPageTools,
  type SharedCitesOutlineItem,
} from "./shared-cites-page-tools"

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
   * Ignored when `layout="page"` — source tools live in the MDX page chrome.
   */
  showSourceControls?: boolean
  /**
   * `"page"` — fumadocs MDX article main pane (desktop / selected cite).
   * `"card"` — bordered card with compact header actions (mobile quote tab
   * without registered tools).
   */
  layout?: "card" | "page"
  /** Controlled source URL for the full-article panel (desktop page layout). */
  articleUrl?: string | null
  /** Setter for {@link articleUrl}. Required when the parent owns the panel. */
  onArticleUrlChange?: (url: string | null) => void
  /** Receives the compiled MDX TOC for Navigation → On this page. */
  onOutlineChange?: (outline: SharedCitesOutlineItem[]) => void
  /**
   * When false, omit the in-article `<h1>` (DocsPageHeader already shows the
   * tag). Defaults to true.
   */
  showTitle?: boolean
}

/**
 * CardContentViewer - Display full evidence card content
 *
 * Shows the complete content of a selected research card with
 * citation information and formatted content. Renders a short prompt when no
 * card is selected. Page layout leaves title / Embiggen / Copy / page tools to
 * the fumadocs Toolbar chrome when it is registered.
 */
export function CardContentViewer({
  selectedResult,
  viewMode,
  setViewMode,
  wordCount,
  showSourceControls = true,
  layout = "card",
  articleUrl: articleUrlProp,
  onArticleUrlChange,
  onOutlineChange,
  showTitle = true,
}: CardContentViewerProps) {
  const [articleUrlState, setArticleUrlState] = useState<string | null>(null)
  const articleControlled = onArticleUrlChange !== undefined
  const articleUrl = articleControlled ? (articleUrlProp ?? null) : articleUrlState
  const setArticleUrl = articleControlled ? onArticleUrlChange! : setArticleUrlState
  const tools = getSharedCitesPageTools()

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
  const sourceUrl = showSourceControls && layout === "card" ? findCardSourceUrl(selectedResult) : null
  const pageSourceUrl = layout === "page" ? findCardSourceUrl(selectedResult) : sourceUrl
  const citeHref = structured.url || pageSourceUrl || sourceUrl
  const showArticle =
    pageSourceUrl !== null &&
    pageSourceUrl !== undefined &&
    articleUrl === pageSourceUrl
  const embiggen = viewMode !== "read"
  const contentMode = !embiggen
    ? "show-all"
    : countHighlightedWords(html) >= MIN_HIGHLIGHTED_WORDS
      ? "highlighted"
      : "underlined"
  const bodyMarkdown =
    cardHtmlToMarkdown(html) ||
    htmlToPlainText(html).trim() ||
    (selectedResult.summary ?? "").trim()

  const citeBlock = (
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
            <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${getYearShade(year)}`}>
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
      {layout === "card" && (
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
      )}
    </div>
  )

  const htmlBody = (
    <div
      className={`prose prose-sm dark:prose-invert max-w-none editor ${contentMode}`}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  )

  const mdxLoading = (
    <p className="text-sm text-muted-foreground" data-testid="shared-cites-mdx-loading">
      Compiling card…
    </p>
  )

  // Page layout prefers fumadocs MDX only — no HTML card-result fallback while
  // loading (that reintroduced the old card UI). Unbound hosts still use HTML.
  const mdxBody =
    layout === "page" && tools?.Viewer ? (
      <tools.Viewer
        markdown={bodyMarkdown}
        contentMode={contentMode}
        onOutlineChange={onOutlineChange}
        fallback={mdxLoading}
      />
    ) : (
      htmlBody
    )

  const articlePane =
    showArticle && pageSourceUrl ? (
      <div className="min-h-0 overflow-hidden border-t @3xl:border-t-0 @3xl:border-l">
        <SourceArticlePanel url={pageSourceUrl} onClose={() => setArticleUrl(null)} />
      </div>
    ) : null

  if (layout === "page") {
    return (
      <div
        className={`@container size-full overflow-hidden ${showArticle ? "grid grid-rows-2 @3xl:grid-cols-2 @3xl:grid-rows-1" : ""}`}
        data-testid="card-page"
      >
        {/* `synergy-slayer-doc` is the content root Marks / Voice / References
            menus query — same class as MDX docs pages. The fumadocs Viewer
            nests another synergy wrapper around the compiled body. */}
        <article
          className="synergy-slayer-doc h-full min-h-0 overflow-y-auto p-6 max-w-full overflow-x-hidden"
          data-docs-zoom=""
        >
          <header className="mb-6 space-y-3 border-b pb-4">
            {showTitle ? (
              <h1 className="text-2xl font-semibold leading-snug tracking-tight">{selectedResult.tag}</h1>
            ) : null}
            {citeBlock}
          </header>
          {mdxBody}
        </article>
        {articlePane}
      </div>
    )
  }

  return (
    <div
      className={`@container size-full overflow-hidden ${showArticle ? "grid grid-rows-2 @3xl:grid-cols-2 @3xl:grid-rows-1" : ""}`}
    >
      <div className="h-full min-h-0 overflow-y-auto p-4 max-w-full overflow-x-hidden">
        <Card>
          <CardContent className="p-6 space-y-4">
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
                  aria-label={embiggen ? "Embiggen on" : "Embiggen off"}
                  className="shrink-0"
                  title={embiggen ? "Embiggen on: only the highlighting is shown" : "Embiggen off: the whole card is shown"}
                  onClick={() => {
                    playUISoundEffect("shutter")
                    setViewMode(embiggen ? "read" : "highlight")
                  }}
                >
                  <Eye className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            </div>
            {citeBlock}
            {htmlBody}
          </CardContent>
        </Card>
      </div>
      {articlePane}
    </div>
  )
}
