/**
 * @fileoverview Reads an organization's page and posts from
 * `/api/organizations/blog/<slug>` for hosts without the Worker.
 *
 * The web app renders `/org/<slug>` and `/org/<slug>/posts/<postSlug>` on the
 * server straight from D1. The browser extension can't, so its client routes
 * (`routes/_client/Org*Route.tsx`) ask the API for the same data — with the
 * session cookie, so a member still sees a members-only page and an author
 * their own draft — and render the same views.
 *
 * @module lib/organizations/client
 */

import type { OrganizationPage, PostDetail, PostSummary } from "./blog"

/** What the signed-in (or signed-out) reader may do on the page. */
export interface OrganizationViewer {
  signedIn: boolean
  role: string | null
  canPublish: boolean
  canManage: boolean
}

/** Posts per page on `/org/<slug>`; the server page uses the same size. */
export const ORG_POSTS_PAGE_SIZE = 10

export type OrganizationHomeResult =
  | { status: "ok"; org: OrganizationPage; viewer: OrganizationViewer; posts: PostSummary[]; page: number; pages: number }
  | { status: "not-found" }
  | { status: "error" }

export type OrganizationPostResult =
  | { status: "ok"; org: OrganizationPage; post: PostDetail; canEdit: boolean }
  | { status: "not-found" }
  | { status: "error" }

/** The 1-based page from a `?page=` value; anything else is page 1. */
export function parseOrgPage(value: string | null | undefined): number {
  const n = Number(value)
  return Number.isInteger(n) && n > 1 ? n : 1
}

/** How many pages `total` published posts fill (at least one). */
export function orgPageCount(total: number, pageSize: number = ORG_POSTS_PAGE_SIZE): number {
  return Math.max(1, Math.ceil((Number.isFinite(total) && total > 0 ? total : 0) / pageSize))
}

/** `/org/<slug>`, or `/org/<slug>?page=<n>` past the first page. */
export function orgPageHref(slug: string, page: number): string {
  return page > 1 ? `/org/${slug}?page=${page}` : `/org/${slug}`
}

const orgApi = (slug: string) => `/api/organizations/blog/${encodeURIComponent(slug)}`

type Fetched = { kind: "ok"; data: unknown } | { kind: "not-found" } | { kind: "error" }

async function getJson(url: string, fetcher: typeof fetch): Promise<Fetched> {
  try {
    const response = await fetcher(url, { credentials: "include" })
    if (response.status === 404) return { kind: "not-found" }
    if (!response.ok) return { kind: "error" }
    return { kind: "ok", data: await response.json() }
  } catch {
    return { kind: "error" }
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null

/**
 * The About section, the viewer's rights and one page of published posts.
 * A missing or members-only organization the reader can't see is
 * `not-found` (the API answers 404 for both); a network or server failure,
 * or a body without the expected fields, is `error`.
 */
export async function fetchOrganizationHome(slug: string, page = 1, fetcher: typeof fetch = fetch): Promise<OrganizationHomeResult> {
  if (!slug) return { status: "not-found" }
  const base = orgApi(slug)
  const [about, list] = await Promise.all([
    getJson(base, fetcher),
    getJson(`${base}/posts?page=${page}&limit=${ORG_POSTS_PAGE_SIZE}`, fetcher),
  ])
  if (about.kind === "not-found") return { status: "not-found" }
  if (about.kind === "error" || list.kind !== "ok") return { status: "error" }
  const aboutData = about.data
  const listData = list.data
  if (!isRecord(aboutData) || !isRecord(aboutData.organization) || !isRecord(aboutData.viewer)) return { status: "error" }
  if (!isRecord(listData) || !Array.isArray(listData.posts)) return { status: "error" }
  return {
    status: "ok",
    org: aboutData.organization as unknown as OrganizationPage,
    viewer: aboutData.viewer as unknown as OrganizationViewer,
    posts: listData.posts as PostSummary[],
    page,
    pages: orgPageCount(typeof listData.total === "number" ? listData.total : 0),
  }
}

/**
 * One post with the organization that published it. A missing post, or a
 * draft the reader may not edit, is `not-found`, as on the web app.
 */
export async function fetchOrganizationPost(slug: string, postSlug: string, fetcher: typeof fetch = fetch): Promise<OrganizationPostResult> {
  if (!slug || !postSlug) return { status: "not-found" }
  const base = orgApi(slug)
  const [about, one] = await Promise.all([getJson(base, fetcher), getJson(`${base}/posts/${encodeURIComponent(postSlug)}`, fetcher)])
  if (about.kind === "not-found" || one.kind === "not-found") return { status: "not-found" }
  if (about.kind === "error" || one.kind === "error") return { status: "error" }
  const aboutData = about.data
  const postData = one.data
  if (!isRecord(aboutData) || !isRecord(aboutData.organization)) return { status: "error" }
  if (!isRecord(postData) || !isRecord(postData.post) || typeof postData.post.body !== "string") return { status: "error" }
  return {
    status: "ok",
    org: aboutData.organization as unknown as OrganizationPage,
    post: postData.post as unknown as PostDetail,
    canEdit: postData.canEdit === true,
  }
}
