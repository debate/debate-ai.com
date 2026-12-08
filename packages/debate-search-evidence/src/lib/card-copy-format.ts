/**
 * @fileoverview Clipboard payloads for the Shared Cites card Copy menu.
 *
 * Mirrors the video watch page's {@link CopyFormat} menu shape and the Debate
 * Editor nav-pane copy modes (cite / tag+cite / tags+cites+highlights), but
 * for a single search result rather than a ProseMirror section.
 *
 * @module lib/card-copy-format
 */

import { parseCardRecord } from "@debate-ai/card-parser"

import { htmlToPlainText } from "./card-ai-analysis"
import { plainText } from "./card-content"

/** Formats the card Copy dropdown can put on the clipboard. */
export type CardCopyFormat = "cite" | "cite-tag" | "highlighted" | "markdown"

/** Menu order and labels for each {@link CardCopyFormat}. */
export const CARD_COPY_FORMATS: ReadonlyArray<{ value: CardCopyFormat; label: string }> = [
  { value: "cite", label: "Cite" },
  { value: "cite-tag", label: "Cite with tag" },
  { value: "highlighted", label: "Tag, cite & highlighted text" },
  { value: "markdown", label: "Full text as markdown" },
]

/** Whether a stored string is one of the {@link CardCopyFormat}s. */
export function isCardCopyFormat(value: unknown): value is CardCopyFormat {
  return CARD_COPY_FORMATS.some((format) => format.value === value)
}

/** Fields the copy helpers need from a search result / card record. */
export interface CopyableCard {
  /** Argument tag line shown as the card heading. */
  tag?: string | null
  /** Full citation when available. */
  cite?: string | null
  /** Short citation (author year) used when `cite` is empty. */
  cite_short?: string | null
  /** Card HTML with `<mark>` / `<u>` highlighting preserved. */
  html?: string | null
  /** Plain-text fallback when HTML is missing. */
  summary?: string | null
}

/** Citation text for clipboard: prefer the full cite, then the short form. */
export function cardCiteText(card: CopyableCard): string {
  return (card.cite || card.cite_short || "").trim()
}

/**
 * Highlighted runs from the card markup, in reading order — the same
 * `<mark>` extract {@link parseCardRecord} uses for Parquet reuse quotes.
 */
export function cardHighlightedText(card: CopyableCard): string {
  const { quotes } = parseCardRecord({
    cite: card.cite ?? undefined,
    markup: card.html ?? undefined,
  })
  return quotes.join(" ").replace(/\s+/g, " ").trim()
}

/**
 * Turns card HTML into a compact Markdown fragment: paragraphs, bold/italic,
 * `==highlights==` for `<mark>`, and `<u>…</u>` for underlining (Debate Editor
 * / reading-mode convention).
 */
export function cardHtmlToMarkdown(html: string): string {
  if (!html.trim()) return ""

  let text = html
    .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>/gi, "  \n")
    .replace(/<\/(p|div|h[1-6]|li|blockquote|tr)>/gi, "\n\n")
    .replace(/<mark\b[^>]*>([\s\S]*?)<\/mark>/gi, (_, inner: string) => `==${plainText(inner)}==`)
    .replace(/<u\b[^>]*>([\s\S]*?)<\/u>/gi, (_, inner: string) => `<u>${plainText(inner)}</u>`)
    .replace(/<(strong|b)\b[^>]*>([\s\S]*?)<\/\1>/gi, (_, _tag: string, inner: string) => `**${plainText(inner)}**`)
    .replace(/<(em|i)\b[^>]*>([\s\S]*?)<\/\1>/gi, (_, _tag: string, inner: string) => `*${plainText(inner)}*`)
    .replace(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_, href: string, inner: string) => {
      const label = plainText(inner) || href
      return `[${label}](${href})`
    })
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()

  return text
}

/** Full-card Markdown: optional `# tag`, citation, then the body. */
export function cardFullMarkdown(card: CopyableCard): string {
  const tag = (card.tag ?? "").trim()
  const cite = cardCiteText(card)
  const body =
    cardHtmlToMarkdown(card.html ?? "") ||
    htmlToPlainText(card.html ?? "") ||
    (card.summary ?? "").trim()

  return [tag && `# ${tag}`, cite, body].filter(Boolean).join("\n\n").trim()
}

/**
 * Clipboard text for a card in the chosen format.
 *
 * - `cite` — citation only
 * - `cite-tag` — tag, then citation (blank line between)
 * - `highlighted` — tag, cite, and highlighted runs (editor nav "full" shape)
 * - `markdown` — full card as Markdown
 */
export function formatCardCopy(format: CardCopyFormat, card: CopyableCard): string {
  const tag = (card.tag ?? "").trim()
  const cite = cardCiteText(card)

  switch (format) {
    case "cite-tag":
      return [tag, cite].filter(Boolean).join("\n\n")
    case "highlighted": {
      const highlighted = cardHighlightedText(card)
      return [tag, cite, highlighted].filter(Boolean).join("\n")
    }
    case "markdown":
      return cardFullMarkdown(card)
    case "cite":
    default:
      return cite
  }
}
