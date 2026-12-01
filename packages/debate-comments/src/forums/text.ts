/**
 * @fileoverview Plain-text helpers for forum posts: the @mention token, and
 * flattening a post's markdown to text for excerpts and notifications.
 *
 * ## The mention token
 *
 * A mention is stored as `@[Display Name](userId)`, the way Discord stores
 * `<@id>`: the id is what makes it a mention (it survives a rename, and it is
 * what the server notifies), and the name is what a reader of the raw text,
 * or of a client that does not render markdown, still understands. A bare
 * `@word` typed without picking someone from the list is just text.
 *
 * No React here, so the server can import it for excerpts.
 *
 * @module debate-comments/forums/text
 */

/** The most members one post can notify by mentioning them. */
export const MAX_MENTIONS_PER_POST = 10;

/** `@[Name](id)`, with the id restricted to the characters account ids use. */
export const MENTION_PATTERN = /@\[([^\]\n]{1,80})\]\(([A-Za-z0-9_-]{1,64})\)/g;

/** One mention found in a post. */
export interface ForumMention {
  id: string;
  name: string;
}

/** The token that mentions `name`, with brackets that would end it stripped from the name. */
export function formatMention(name: string, id: string): string {
  const safeName = name.replace(/[[\]\n]/g, "").trim().slice(0, 80) || "member";
  return `@[${safeName}](${id})`;
}

/** The distinct members a post mentions, in the order first mentioned, capped at {@link MAX_MENTIONS_PER_POST}. */
export function extractMentions(body: string): ForumMention[] {
  const found = new Map<string, ForumMention>();
  for (const match of body.matchAll(MENTION_PATTERN)) {
    const [, name, id] = match;
    if (!found.has(id)) found.set(id, { id, name });
    if (found.size >= MAX_MENTIONS_PER_POST) break;
  }
  return [...found.values()];
}

/**
 * A post's markdown as one line of plain text: mentions become `@Name`,
 * links become their text, and the markers for emphasis, code, quotes,
 * headings, lists and spoilers are dropped. Spoilers are replaced outright so
 * an excerpt never gives one away.
 */
export function markdownToPlainText(body: string): string {
  return body
    .replace(/```[^\n]*\n?([\s\S]*?)```/g, "$1")
    .replace(MENTION_PATTERN, "@$1")
    .replace(/\|\|[\s\S]+?\|\|/g, "[spoiler]")
    .replace(/\[([^\]\n]+)\]\(([^)\s]+)\)/g, "$1")
    .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+[.)])\s+/gm, "")
    .replace(/(\*\*|__|~~|`)/g, "")
    .replace(/(^|\s)[*_](\S[^*_\n]*?)[*_](?=\s|$|[.,!?;:])/g, "$1$2")
    .replace(/\s+/g, " ")
    .trim();
}

/** The first `length` characters of a post's plain text, cut on a word when one is near. */
export function plainTextExcerpt(body: string, length: number): string {
  const flat = markdownToPlainText(body);
  if (flat.length <= length) return flat;
  const window = flat.slice(0, length);
  const lastSpace = window.lastIndexOf(" ");
  const cut = lastSpace > length / 2 ? window.slice(0, lastSpace) : window;
  return `${cut}…`;
}
