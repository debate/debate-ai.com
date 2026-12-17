/**
 * @fileoverview Markdown → HTML for the AI Analysis sidebar's card review.
 *
 * The model is asked for short Markdown headings and bullet lists (Claim,
 * Warrants, Support score, Flaws, Extensions). The sidebar used to dump that
 * raw text in a `<pre>`; this renders it so headings and lists read as HTML.
 *
 * Same lockdown rules as the video-document and docs-answer renderers:
 *   - raw HTML in the source is shown as text, never parsed;
 *   - links keep only `http(s)` / `mailto` URLs and open in a new tab;
 *   - images fall back to their alt text (analyses don't need them).
 *
 * @module lib/card-ai-analysis-markdown
 */

import { Marked, type Tokens } from "marked";

const SAFE_URL = /^(https?:|mailto:)/i;

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function safeUrl(href: string | null | undefined): string | null {
  const trimmed = (href ?? "").trim();
  return SAFE_URL.test(trimmed) ? trimmed : null;
}

const marked = new Marked({ gfm: true, breaks: true, async: false });

marked.use({
  renderer: {
    html({ text }: Tokens.HTML | Tokens.Tag) {
      return escapeHtml(text);
    },
    link({ href, title, tokens }: Tokens.Link) {
      const label = this.parser.parseInline(tokens);
      const url = safeUrl(href);
      if (!url) return label;
      const titleAttr = title ? ` title="${escapeHtml(title)}"` : "";
      return `<a href="${escapeHtml(url)}"${titleAttr} target="_blank" rel="noopener noreferrer nofollow">${label}</a>`;
    },
    image({ text }: Tokens.Image) {
      return escapeHtml(text);
    },
  },
});

/** Card analysis Markdown as sanitized HTML for the sidebar. */
export function renderCardAiAnalysisHtml(markdown: string): string {
  return marked.parse(markdown ?? "") as string;
}
