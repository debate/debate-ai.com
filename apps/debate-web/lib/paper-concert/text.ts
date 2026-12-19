/**
 * @fileoverview Normalize scraped Google Doc text so update checks ignore
 * whitespace and HTML wrapping, and so converters see one paragraph per line.
 *
 * @module lib/paper-concert/text
 */

const BLOCK_CLOSE = /<\/(p|div|h[1-6]|li|tr|blockquote|section|article)>/gi;

/** Decode the few entities Google Docs / extract-webpage actually emit. */
export function decodeEntities(value: string): string {
  return value
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)));
}

/**
 * Turn QwkSearch article HTML (or already-plain export text) into paper text
 * with one block per line. Consecutive blank lines collapse to one.
 */
export function paperTextFromExtract(raw: string): string {
  const looksLikeHtml = /<\/?[a-z][\s\S]*>/i.test(raw);
  const text = looksLikeHtml
    ? decodeEntities(
        raw
          .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, " ")
          .replace(/<br\s*\/?>/gi, "\n")
          .replace(BLOCK_CLOSE, "\n")
          .replace(/<[^>]+>/g, ""),
      )
    : raw.replace(/^\uFEFF/, "");

  return text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trimEnd())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Collapse a paper to the form hashed for update checks. */
export function normalizePaperText(text: string): string {
  return paperTextFromExtract(text)
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n+/g, "\n")
    .trim();
}

/** SHA-256 hex of the normalized paper text. */
export async function hashPaperText(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(normalizePaperText(text));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function wordCount(text: string): number {
  const trimmed = normalizePaperText(text);
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

/** Strip Synergy MDX markup so a published paragraph can be matched to Doc text. */
export function stripPaperMarkup(value: string): string {
  return value
    .replace(/==/g, "")
    .replace(/\*\*/g, "")
    .replace(/<\/?[^>]+>/g, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[*_]/g, "")
    .replace(/\\\[/g, "[")
    .replace(/\\\]/g, "]")
    .replace(/\s+/g, " ")
    .replace(/[.,;:!?]+$/g, "")
    .trim()
    .toLowerCase();
}
