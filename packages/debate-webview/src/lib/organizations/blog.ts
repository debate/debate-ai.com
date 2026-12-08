/**
 * @fileoverview The pure half of organization blogs: who may publish, how a
 * post's fields are validated, how its Markdown becomes safe HTML, and how an
 * organization's feed becomes RSS. No database and no request, so every rule
 * here is unit-testable; `blog-queries.ts` reads and writes the tables.
 *
 * ## Roles
 *
 * Organizations are better-auth's organization plugin: a member's `role` is
 * `owner`, `admin` or `member` (a comma-separated list when a member holds
 * several). Owners and admins always publish, edit and delete any post and
 * edit the About section. A plain member publishes only when the owner has
 * switched on `membersCanPublish`, and then edits and deletes only their own
 * posts.
 *
 * It lives in `@debate-ai/webview` so the organization pages render the same
 * way under Next (`apps/debate-web/app/org`) and in hosts without it
 * (`routes/_client/Org*Route.tsx`); the web app's queries and API routes
 * import it from here.
 *
 * @module lib/organizations/blog
 */

import { Marked } from "marked"

export const POST_STATUSES = ["draft", "published"] as const
export type PostStatus = (typeof POST_STATUSES)[number]

export const MAX_TITLE_LENGTH = 140
export const MAX_BODY_LENGTH = 50_000
export const MAX_SLUG_LENGTH = 80
export const MAX_DESCRIPTION_LENGTH = 1_000
export const MAX_LOCATION_LENGTH = 120
export const MAX_URL_LENGTH = 500
export const MAX_PROFILE_LINKS = 8
export const EXCERPT_LENGTH = 200

/** Posts one person may create per hour and per day (see {@link postWriteWait}). */
export const POST_CREATE_LIMIT = { perHour: 10, perDay: 30 } as const
/** Writes (creates and edits) one person may make per hour. */
export const POST_WRITE_LIMIT = { perHour: 60 } as const

export type Result<T> = { ok: true; value: T } | { ok: false; error: string }

const ok = <T>(value: T): Result<T> => ({ ok: true, value })
const fail = (error: string): Result<never> => ({ ok: false, error })

function roles(role: string | null | undefined): string[] {
  return (role ?? "").split(",").map((r) => r.trim()).filter(Boolean)
}

/** Owners and admins: they run the organization's page. */
export function isOrgManager(role: string | null | undefined): boolean {
  return roles(role).some((r) => r === "owner" || r === "admin")
}

/** Whether `role` may write posts, given the organization's `membersCanPublish` switch. */
export function canPublishPosts(role: string | null | undefined, membersCanPublish: boolean): boolean {
  if (isOrgManager(role)) return true
  return membersCanPublish && roles(role).length > 0
}

/** Whether `role` may edit or delete a post written by `postAuthorId`. */
export function canModifyPost(
  role: string | null | undefined,
  membersCanPublish: boolean,
  userId: string,
  postAuthorId: string,
): boolean {
  if (isOrgManager(role)) return true
  return canPublishPosts(role, membersCanPublish) && userId === postAuthorId
}

/**
 * A URL slug from free text: lowercase ASCII words joined by hyphens.
 * Accents are folded (`café` → `cafe`); text with no letters or digits gives `""`.
 */
export function slugify(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, MAX_SLUG_LENGTH)
    .replace(/-+$/g, "")
}

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

export function parseSlug(value: unknown): Result<string> {
  if (typeof value !== "string" || !value.trim()) return fail("Provide a slug.")
  const slug = value.trim()
  if (slug.length > MAX_SLUG_LENGTH) return fail(`Slugs are at most ${MAX_SLUG_LENGTH} characters.`)
  if (!SLUG_PATTERN.test(slug)) return fail("Slugs use lowercase letters, digits and single hyphens.")
  return ok(slug)
}

export function parseTitle(value: unknown): Result<string> {
  if (typeof value !== "string" || !value.trim()) return fail("Give the post a title.")
  const title = value.trim().replace(/\s+/g, " ")
  if (title.length > MAX_TITLE_LENGTH) return fail(`Titles are at most ${MAX_TITLE_LENGTH} characters.`)
  return ok(title)
}

export function parseBody(value: unknown): Result<string> {
  if (typeof value !== "string" || !value.trim()) return fail("Write something in the post.")
  if (value.length > MAX_BODY_LENGTH) return fail(`Posts are at most ${MAX_BODY_LENGTH.toLocaleString("en-US")} characters.`)
  return ok(value.replace(/\r\n?/g, "\n"))
}

/** An `https://` (or `http://`) URL, or `null` for blank input when `optional`. */
export function parseWebUrl(value: unknown, label: string): Result<string | null> {
  if (value === null || value === undefined || (typeof value === "string" && !value.trim())) return ok(null)
  if (typeof value !== "string") return fail(`${label} must be a web address.`)
  const text = value.trim()
  if (text.length > MAX_URL_LENGTH) return fail(`${label} is too long.`)
  let url: URL
  try {
    url = new URL(text)
  } catch {
    return fail(`${label} must be a full web address starting with https://.`)
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return fail(`${label} must start with https://.`)
  return ok(url.toString())
}

export function parseStatus(value: unknown): Result<PostStatus> {
  return POST_STATUSES.includes(value as PostStatus) ? ok(value as PostStatus) : fail('Status must be "draft" or "published".')
}

export function parseDescription(value: unknown): Result<string> {
  if (value === null || value === undefined) return ok("")
  if (typeof value !== "string") return fail("The description must be text.")
  const text = value.trim()
  if (text.length > MAX_DESCRIPTION_LENGTH) return fail(`The description is at most ${MAX_DESCRIPTION_LENGTH} characters.`)
  return ok(text)
}

export function parseLocation(value: unknown): Result<string | null> {
  if (value === null || value === undefined) return ok(null)
  if (typeof value !== "string") return fail("The location must be text.")
  const text = value.trim().replace(/\s+/g, " ")
  if (text.length > MAX_LOCATION_LENGTH) return fail(`The location is at most ${MAX_LOCATION_LENGTH} characters.`)
  return ok(text || null)
}

export interface ProfileLink {
  label: string
  url: string
}

/** The About section's extra links: up to {@link MAX_PROFILE_LINKS} `{ label, url }` pairs. */
/* ---------- Shapes the API returns ---------- */

export interface OrganizationPage {
  id: string
  name: string
  slug: string
  logo: string | null
  description: string
  website: string | null
  location: string | null
  links: ProfileLink[]
  isPublic: boolean
  membersCanPublish: boolean
  /** Whether an owner has ever saved the About form (a row exists). */
  hasProfile: boolean
  memberCount: number
  /** Epoch seconds the organization was created. */
  createdAt: number
  /** Epoch seconds the About section last changed, or the creation time. */
  updatedAt: number
}

export interface PostSummary {
  id: string
  slug: string
  title: string
  excerpt: string
  coverImage: string | null
  status: PostStatus
  /** Epoch seconds; `null` while a draft. */
  publishedAt: number | null
  createdAt: number
  updatedAt: number
  author: { id: string; name: string; image: string | null }
}

export interface PostDetail extends PostSummary {
  body: string
}

/** A published post with the organization that published it, for the News tab. */
export interface NetworkPost extends PostSummary {
  organization: { name: string; slug: string; logo: string | null }
}

export function parseProfileLinks(value: unknown): Result<ProfileLink[]> {
  if (value === null || value === undefined) return ok([])
  if (!Array.isArray(value)) return fail("Links must be a list.")
  if (value.length > MAX_PROFILE_LINKS) return fail(`Add at most ${MAX_PROFILE_LINKS} links.`)
  const links: ProfileLink[] = []
  for (const entry of value) {
    const raw = (entry ?? {}) as { label?: unknown; url?: unknown }
    const url = parseWebUrl(raw.url, "A link")
    if (!url.ok) return url
    if (!url.value) continue
    const label = typeof raw.label === "string" ? raw.label.trim().slice(0, 60) : ""
    links.push({ label: label || new URL(url.value).hostname, url: url.value })
  }
  return ok(links)
}

/** Reads the stored `links` JSON, dropping anything malformed rather than failing a page render. */
export function readProfileLinks(json: string | null | undefined): ProfileLink[] {
  try {
    const parsed = parseProfileLinks(JSON.parse(json || "[]"))
    return parsed.ok ? parsed.value : []
  } catch {
    return []
  }
}

const escapeHtml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;")

/** A link or image target that is safe to put in an attribute, or `null`. */
function safeHref(href: string): string | null {
  const text = href.trim()
  if (text.startsWith("/") && !text.startsWith("//")) return text
  if (text.startsWith("#")) return text
  try {
    const url = new URL(text)
    return url.protocol === "https:" || url.protocol === "http:" || url.protocol === "mailto:" ? text : null
  } catch {
    return null
  }
}

const postMarked = new Marked({
  gfm: true,
  breaks: false,
  renderer: {
    // Raw HTML in a post is shown as text, never run: the preview and the
    // published page both go through this renderer.
    html: (token) => escapeHtml(token.text),
    link({ href, title, tokens }) {
      const inner = this.parser.parseInline(tokens)
      const safe = safeHref(href)
      if (!safe) return inner
      const external = /^https?:/i.test(safe)
      const rel = external ? ' rel="noopener noreferrer nofollow ugc" target="_blank"' : ""
      return `<a href="${escapeHtml(safe)}"${title ? ` title="${escapeHtml(title)}"` : ""}${rel}>${inner}</a>`
    },
    image({ href, title, text }) {
      const safe = safeHref(href)
      if (!safe || safe.startsWith("mailto:")) return escapeHtml(text)
      return `<img src="${escapeHtml(safe)}" alt="${escapeHtml(text)}"${title ? ` title="${escapeHtml(title)}"` : ""} loading="lazy">`
    },
  },
})

/** A post's Markdown as HTML. Raw HTML is escaped and only web, mail and relative URLs survive. */
export function renderPostMarkdown(markdown: string): string {
  return (postMarked.parse(markdown, { async: false }) as string).trim()
}

/** Plain text of a Markdown body, for excerpts and meta descriptions. */
export function markdownToPlainText(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/<[^>]*>/g, " ")
    .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+\.)\s+/gm, "")
    .replace(/(\*\*|__|\*|_|~~)/g, "")
    .replace(/\s+/g, " ")
    .trim()
}

/** The first {@link EXCERPT_LENGTH} characters of a body as plain text, cut at a word. */
export function makeExcerpt(markdown: string): string {
  const text = markdownToPlainText(markdown)
  if (text.length <= EXCERPT_LENGTH) return text
  const cut = text.slice(0, EXCERPT_LENGTH)
  const space = cut.lastIndexOf(" ")
  return `${(space > EXCERPT_LENGTH * 0.6 ? cut.slice(0, space) : cut).replace(/[\s.,;:!?-]+$/, "")}…`
}

const HOUR = 3600
const DAY = 86_400

/**
 * Seconds until a writer may write again, or 0 when they may now.
 *
 * @param createdAt - Epoch seconds of the writer's posts created in the last day, newest first.
 * @param writtenAt - Epoch seconds of the writer's posts created or edited in the last hour.
 * @param kind - `create` is held to the create limits, `edit` only to the write limit.
 */
export function postWriteWait(
  kind: "create" | "edit",
  createdAt: readonly number[],
  writtenAt: readonly number[],
  now: number = Math.floor(Date.now() / 1000),
): number {
  const waits: number[] = []
  const inHour = writtenAt.filter((t) => t > now - HOUR).sort((a, b) => b - a)
  if (inHour.length >= POST_WRITE_LIMIT.perHour) waits.push(inHour[POST_WRITE_LIMIT.perHour - 1]! + HOUR - now)
  if (kind === "create") {
    const sorted = [...createdAt].filter((t) => t > now - DAY).sort((a, b) => b - a)
    if (sorted.length >= POST_CREATE_LIMIT.perDay) waits.push(sorted[POST_CREATE_LIMIT.perDay - 1]! + DAY - now)
    const created = sorted.filter((t) => t > now - HOUR)
    if (created.length >= POST_CREATE_LIMIT.perHour) waits.push(created[POST_CREATE_LIMIT.perHour - 1]! + HOUR - now)
  }
  return waits.length === 0 ? 0 : Math.max(1, ...waits)
}

export interface FeedPost {
  slug: string
  title: string
  excerpt: string
  /** Epoch seconds. */
  publishedAt: number
  authorName: string
}

const xmlEscape = (text: string) =>
  text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")

/**
 * An RSS 2.0 document for one organization's published posts.
 *
 * @param origin - The site origin, no trailing slash.
 */
export function buildOrganizationRss(
  org: { name: string; slug: string; description: string },
  posts: readonly FeedPost[],
  origin: string,
): string {
  const home = `${origin}/org/${org.slug}`
  const items = posts
    .map((post) => {
      const link = `${home}/posts/${post.slug}`
      return [
        "    <item>",
        `      <title>${xmlEscape(post.title)}</title>`,
        `      <link>${xmlEscape(link)}</link>`,
        `      <guid isPermaLink="true">${xmlEscape(link)}</guid>`,
        `      <pubDate>${new Date(post.publishedAt * 1000).toUTCString()}</pubDate>`,
        `      <dc:creator>${xmlEscape(post.authorName)}</dc:creator>`,
        `      <description>${xmlEscape(post.excerpt)}</description>`,
        "    </item>",
      ].join("\n")
    })
    .join("\n")
  const newest = posts.reduce((max, post) => Math.max(max, post.publishedAt), 0)
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/elements/1.1/">',
    "  <channel>",
    `    <title>${xmlEscape(org.name)}</title>`,
    `    <link>${xmlEscape(home)}</link>`,
    `    <description>${xmlEscape(org.description || `News from ${org.name}`)}</description>`,
    `    <atom:link href="${xmlEscape(`${home}/rss.xml`)}" rel="self" type="application/rss+xml"/>`,
    ...(newest ? [`    <lastBuildDate>${new Date(newest * 1000).toUTCString()}</lastBuildDate>`] : []),
    items,
    "  </channel>",
    "</rss>",
    "",
  ].join("\n")
}
