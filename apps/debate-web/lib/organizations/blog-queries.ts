/**
 * @fileoverview The database half of organization blogs: an organization's
 * public homepage (About + feed), its posts, and the cross-organization feed
 * the News tab shows. The rules (who may publish, validation, rate limits)
 * live in `blog.ts`; this file only reads and writes.
 *
 * Visibility: an organization's page and posts are public only once an owner
 * has set `organization_profiles.isPublic`. Members always see their own
 * organization's page, drafts excepted, which only people who may publish see.
 *
 * @module lib/organizations/blog-queries
 */

import { and, count, desc, eq, gt, inArray, ne, sql } from "drizzle-orm"
import type { DB } from "@/lib/contacts/server"
import { member, organization, organizationPosts, organizationProfiles, user } from "@/lib/database/schema"
import {
  canModifyPost,
  canPublishPosts,
  isOrgManager,
  makeExcerpt,
  postWriteWait,
  readProfileLinks,
  type PostStatus,
  type ProfileLink,
} from "./blog"
import { ensureOrganizationBlogTables } from "./ensure-tables"

const seconds = (date: Date | null | undefined): number | null => (date ? Math.floor(date.getTime() / 1000) : null)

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

/** The organization behind `slug`, with its About fields and member count, or `null`. */
export async function getOrganizationPage(db: DB, slug: string): Promise<OrganizationPage | null> {
  await ensureOrganizationBlogTables(db)
  const [row] = await db
    .select({
      id: organization.id,
      name: organization.name,
      slug: organization.slug,
      logo: organization.logo,
      createdAt: organization.createdAt,
      profile: organizationProfiles,
    })
    .from(organization)
    .leftJoin(organizationProfiles, eq(organizationProfiles.organizationId, organization.id))
    .where(eq(organization.slug, slug))
    .limit(1)
  if (!row) return null
  const [members] = await db.select({ n: count() }).from(member).where(eq(member.organizationId, row.id))
  const profile = row.profile
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    logo: row.logo,
    description: profile?.description ?? "",
    website: profile?.website ?? null,
    location: profile?.location ?? null,
    links: readProfileLinks(profile?.links),
    isPublic: profile?.isPublic ?? false,
    membersCanPublish: profile?.membersCanPublish ?? false,
    hasProfile: !!profile,
    memberCount: members?.n ?? 0,
    createdAt: seconds(row.createdAt)!,
    updatedAt: seconds(profile?.updatedAt) ?? seconds(row.createdAt)!,
  }
}

/** The viewer's role in an organization (`owner`, `admin`, `member`…), or `null` for a non-member. */
export async function getMemberRole(db: DB, organizationId: string, userId: string | null | undefined): Promise<string | null> {
  if (!userId) return null
  const [row] = await db
    .select({ role: member.role })
    .from(member)
    .where(and(eq(member.organizationId, organizationId), eq(member.userId, userId)))
    .limit(1)
  return row?.role ?? null
}

/** What one viewer may do on one organization's page. */
export interface OrganizationAccess {
  org: OrganizationPage
  role: string | null
  /** May see the page: it is public, or the viewer is a member. */
  canView: boolean
  canPublish: boolean
  canManage: boolean
}

/**
 * Resolves an organization and the viewer's rights on it, or `null` when no
 * such organization exists *or* the viewer may not even know it exists (a
 * non-public page answers exactly like a missing one).
 */
export async function resolveOrganizationAccess(
  db: DB,
  slug: string,
  userId: string | null | undefined,
): Promise<OrganizationAccess | null> {
  const org = await getOrganizationPage(db, slug)
  if (!org) return null
  const role = await getMemberRole(db, org.id, userId)
  const canView = org.isPublic || role !== null
  if (!canView) return null
  return {
    org,
    role,
    canView,
    canPublish: canPublishPosts(role, org.membersCanPublish),
    canManage: isOrgManager(role),
  }
}

/** Whether `access` lets the viewer edit or delete a post written by `authorId`. */
export function mayModifyPost(access: OrganizationAccess, userId: string, authorId: string): boolean {
  return canModifyPost(access.role, access.org.membersCanPublish, userId, authorId)
}

const summaryColumns = {
  id: organizationPosts.id,
  slug: organizationPosts.slug,
  title: organizationPosts.title,
  excerpt: organizationPosts.excerpt,
  coverImage: organizationPosts.coverImage,
  status: organizationPosts.status,
  publishedAt: organizationPosts.publishedAt,
  createdAt: organizationPosts.createdAt,
  updatedAt: organizationPosts.updatedAt,
  authorId: organizationPosts.authorId,
  authorName: user.name,
  authorImage: user.image,
}

type SummaryRow = {
  id: string
  slug: string
  title: string
  excerpt: string
  coverImage: string | null
  status: string
  publishedAt: Date | null
  createdAt: Date
  updatedAt: Date
  authorId: string
  authorName: string | null
  authorImage: string | null
}

function toSummary(row: SummaryRow): PostSummary {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    excerpt: row.excerpt,
    coverImage: row.coverImage,
    status: row.status === "published" ? "published" : "draft",
    publishedAt: seconds(row.publishedAt),
    createdAt: seconds(row.createdAt)!,
    updatedAt: seconds(row.updatedAt)!,
    author: { id: row.authorId, name: row.authorName ?? "Member", image: row.authorImage ?? null },
  }
}

export interface ListPostsOptions {
  /** Which posts: published only (the public feed), or drafts as well. */
  status: "published" | "all"
  /** Narrow to one author (a member who may only see their own drafts). */
  authorId?: string
  limit: number
  offset?: number
}

/** One organization's posts, newest first (drafts by last edit, published by publish time). */
export async function listOrganizationPosts(db: DB, organizationId: string, options: ListPostsOptions): Promise<PostSummary[]> {
  await ensureOrganizationBlogTables(db)
  const where = and(
    eq(organizationPosts.organizationId, organizationId),
    options.status === "published" ? eq(organizationPosts.status, "published") : undefined,
    options.authorId ? eq(organizationPosts.authorId, options.authorId) : undefined,
  )
  const rows = await db
    .select(summaryColumns)
    .from(organizationPosts)
    .leftJoin(user, eq(user.id, organizationPosts.authorId))
    .where(where)
    .orderBy(
      options.status === "published"
        ? desc(organizationPosts.publishedAt)
        : desc(sql`coalesce(${organizationPosts.publishedAt}, ${organizationPosts.updatedAt})`),
      desc(organizationPosts.id),
    )
    .limit(options.limit)
    .offset(options.offset ?? 0)
  return rows.map(toSummary)
}

/** How many posts are published, for pagination. */
export async function countPublishedPosts(db: DB, organizationId: string): Promise<number> {
  await ensureOrganizationBlogTables(db)
  const [row] = await db
    .select({ n: count() })
    .from(organizationPosts)
    .where(and(eq(organizationPosts.organizationId, organizationId), eq(organizationPosts.status, "published")))
  return row?.n ?? 0
}

/** One post with its body, or `null`. The caller decides whether a draft may be shown. */
export async function getOrganizationPost(db: DB, organizationId: string, slug: string): Promise<PostDetail | null> {
  await ensureOrganizationBlogTables(db)
  const [row] = await db
    .select({ ...summaryColumns, body: organizationPosts.body })
    .from(organizationPosts)
    .leftJoin(user, eq(user.id, organizationPosts.authorId))
    .where(and(eq(organizationPosts.organizationId, organizationId), eq(organizationPosts.slug, slug)))
    .limit(1)
  return row ? { ...toSummary(row), body: row.body } : null
}

/**
 * The newest published posts across every public organization: the News tab's
 * "Organizations" source. Posts of organizations that have not opted in are
 * never listed.
 */
export async function listNetworkPosts(db: DB, limit: number): Promise<NetworkPost[]> {
  await ensureOrganizationBlogTables(db)
  const rows = await db
    .select({
      ...summaryColumns,
      orgName: organization.name,
      orgSlug: organization.slug,
      orgLogo: organization.logo,
    })
    .from(organizationPosts)
    .innerJoin(organization, eq(organization.id, organizationPosts.organizationId))
    .innerJoin(organizationProfiles, eq(organizationProfiles.organizationId, organization.id))
    .leftJoin(user, eq(user.id, organizationPosts.authorId))
    .where(and(eq(organizationPosts.status, "published"), eq(organizationProfiles.isPublic, true)))
    .orderBy(desc(organizationPosts.publishedAt), desc(organizationPosts.id))
    .limit(limit)
  return rows.map((row: SummaryRow & { orgName: string; orgSlug: string; orgLogo: string | null }) => ({
    ...toSummary(row),
    organization: { name: row.orgName, slug: row.orgSlug, logo: row.orgLogo },
  }))
}

/** A slug not yet used in the organization: `base`, else `base-2`, `base-3`… */
export async function uniquePostSlug(db: DB, organizationId: string, base: string, excludeId?: string): Promise<string> {
  const root = base || "post"
  const taken = await db
    .select({ slug: organizationPosts.slug })
    .from(organizationPosts)
    .where(
      and(
        eq(organizationPosts.organizationId, organizationId),
        sql`(${organizationPosts.slug} = ${root} OR ${organizationPosts.slug} LIKE ${`${root}-%`})`,
        excludeId ? ne(organizationPosts.id, excludeId) : undefined,
      ),
    )
  const used = new Set(taken.map((row: { slug: string }) => row.slug))
  if (!used.has(root)) return root
  for (let n = 2; ; n++) {
    const suffix = `-${n}`
    const candidate = `${root.slice(0, 80 - suffix.length)}${suffix}`
    if (!used.has(candidate)) return candidate
  }
}

/** Whether `slug` is free in the organization (ignoring post `excludeId`). */
export async function isPostSlugFree(db: DB, organizationId: string, slug: string, excludeId?: string): Promise<boolean> {
  const [row] = await db
    .select({ id: organizationPosts.id })
    .from(organizationPosts)
    .where(
      and(
        eq(organizationPosts.organizationId, organizationId),
        eq(organizationPosts.slug, slug),
        excludeId ? ne(organizationPosts.id, excludeId) : undefined,
      ),
    )
    .limit(1)
  return !row
}

/** Seconds `userId` must wait before writing again; 0 when they may now. See {@link postWriteWait}. */
export async function writeWaitSeconds(
  db: DB,
  userId: string,
  kind: "create" | "edit",
  now: number = Math.floor(Date.now() / 1000),
): Promise<number> {
  await ensureOrganizationBlogTables(db)
  const dayAgo = new Date((now - 86_400) * 1000)
  const hourAgo = new Date((now - 3_600) * 1000)
  const [created, written] = await Promise.all([
    db
      .select({ at: organizationPosts.createdAt })
      .from(organizationPosts)
      .where(and(eq(organizationPosts.authorId, userId), gt(organizationPosts.createdAt, dayAgo)))
      .orderBy(desc(organizationPosts.createdAt))
      .limit(100),
    db
      .select({ at: organizationPosts.updatedAt })
      .from(organizationPosts)
      .where(and(eq(organizationPosts.authorId, userId), gt(organizationPosts.updatedAt, hourAgo)))
      .orderBy(desc(organizationPosts.updatedAt))
      .limit(100),
  ])
  return postWriteWait(
    kind,
    created.map((row: { at: Date }) => Math.floor(row.at.getTime() / 1000)),
    written.map((row: { at: Date }) => Math.floor(row.at.getTime() / 1000)),
    now,
  )
}

export interface NewPost {
  organizationId: string
  authorId: string
  slug: string
  title: string
  body: string
  coverImage: string | null
  status: PostStatus
}

export async function insertOrganizationPost(db: DB, input: NewPost, now: Date = new Date()): Promise<string> {
  const id = crypto.randomUUID()
  await db.insert(organizationPosts).values({
    id,
    organizationId: input.organizationId,
    authorId: input.authorId,
    slug: input.slug,
    title: input.title,
    excerpt: makeExcerpt(input.body),
    body: input.body,
    coverImage: input.coverImage,
    status: input.status,
    publishedAt: input.status === "published" ? now : null,
    createdAt: now,
    updatedAt: now,
  })
  return id
}

export interface PostPatch {
  slug?: string
  title?: string
  body?: string
  coverImage?: string | null
  status?: PostStatus
}

/**
 * Applies a patch. Publishing a draft stamps `publishedAt`; editing an
 * already-published post keeps its date, so an edit never re-orders the feed;
 * unpublishing clears it.
 */
export async function updateOrganizationPost(
  db: DB,
  current: { id: string; status: PostStatus; publishedAt: number | null },
  patch: PostPatch,
  now: Date = new Date(),
): Promise<void> {
  const values: Partial<typeof organizationPosts.$inferInsert> = { updatedAt: now }
  if (patch.slug !== undefined) values.slug = patch.slug
  if (patch.title !== undefined) values.title = patch.title
  if (patch.body !== undefined) {
    values.body = patch.body
    values.excerpt = makeExcerpt(patch.body)
  }
  if (patch.coverImage !== undefined) values.coverImage = patch.coverImage
  if (patch.status !== undefined && patch.status !== current.status) {
    values.status = patch.status
    values.publishedAt = patch.status === "published" ? now : null
  }
  await db.update(organizationPosts).set(values).where(eq(organizationPosts.id, current.id))
}

export async function deleteOrganizationPost(db: DB, postId: string): Promise<void> {
  await db.delete(organizationPosts).where(eq(organizationPosts.id, postId))
}

export interface ProfileInput {
  description: string
  website: string | null
  location: string | null
  links: ProfileLink[]
  isPublic: boolean
  membersCanPublish: boolean
  /** `undefined` leaves the organization's logo alone; `null` clears it. */
  logo?: string | null
}

/** Saves the About section (creating the profile row on first save). */
export async function saveOrganizationProfile(db: DB, organizationId: string, input: ProfileInput, now: Date = new Date()): Promise<void> {
  await ensureOrganizationBlogTables(db)
  const values = {
    description: input.description,
    website: input.website,
    location: input.location,
    links: JSON.stringify(input.links),
    isPublic: input.isPublic,
    membersCanPublish: input.membersCanPublish,
    updatedAt: now,
  }
  await db
    .insert(organizationProfiles)
    .values({ organizationId, ...values })
    .onConflictDoUpdate({ target: organizationProfiles.organizationId, set: values })
  if (input.logo !== undefined) {
    await db.update(organization).set({ logo: input.logo }).where(eq(organization.id, organizationId))
  }
}

/** Public organizations that have at least one published post, for the sitemap. */
export async function listOrganizationSitemapEntries(db: DB): Promise<{ path: string; lastModified?: Date }[]> {
  await ensureOrganizationBlogTables(db)
  const orgs = await db
    .select({ id: organization.id, slug: organization.slug, updatedAt: organizationProfiles.updatedAt })
    .from(organization)
    .innerJoin(organizationProfiles, eq(organizationProfiles.organizationId, organization.id))
    .where(eq(organizationProfiles.isPublic, true))
  if (orgs.length === 0) return []
  const posts = await db
    .select({
      organizationId: organizationPosts.organizationId,
      slug: organizationPosts.slug,
      updatedAt: organizationPosts.updatedAt,
      publishedAt: organizationPosts.publishedAt,
    })
    .from(organizationPosts)
    .where(
      and(
        eq(organizationPosts.status, "published"),
        inArray(
          organizationPosts.organizationId,
          orgs.map((org: { id: string }) => org.id),
        ),
      ),
    )
    .orderBy(desc(organizationPosts.publishedAt))
    .limit(5000)
  const slugById = new Map<string, string>(orgs.map((org: { id: string; slug: string }) => [org.id, org.slug]))
  const newestByOrg = new Map<string, Date>()
  const entries: { path: string; lastModified?: Date }[] = []
  for (const post of posts as { organizationId: string; slug: string; updatedAt: Date }[]) {
    const orgSlug = slugById.get(post.organizationId)
    if (!orgSlug) continue
    entries.push({ path: `/org/${orgSlug}/posts/${post.slug}`, lastModified: post.updatedAt })
    const seen = newestByOrg.get(post.organizationId)
    if (!seen || post.updatedAt > seen) newestByOrg.set(post.organizationId, post.updatedAt)
  }
  for (const org of orgs as { id: string; slug: string; updatedAt: Date }[]) {
    entries.unshift({ path: `/org/${org.slug}`, lastModified: newestByOrg.get(org.id) ?? org.updatedAt })
  }
  return entries
}
