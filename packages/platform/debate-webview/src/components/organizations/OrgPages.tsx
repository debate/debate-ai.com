/**
 * @fileoverview The bodies of `/org/<slug>` and `/org/<slug>/posts/<postSlug>`.
 *
 * The web app's server pages (`apps/debate-web/app/org`) read D1 and render
 * these with JSON-LD and metadata around them; the extension's client routes
 * (`routes/_client/Org*Route.tsx`) fetch the same data from the API and render
 * the same views, so both hosts show identical pages.
 */

import Link from "next/link"
import { renderPostMarkdown, type OrganizationPage, type PostDetail, type PostSummary } from "../../lib/organizations/blog"
import { orgPageHref } from "../../lib/organizations/client"
import { formatPostDate, OrgAbout, OrgLogo, OrgPostCard } from "./OrgUi"
import { PostBody } from "./PostBody"

/** The organization homepage: About, RSS and Manage links, and one page of News. */
export function OrgHomeView({
  org,
  posts,
  page,
  pages,
  canPublish,
  canManage,
}: {
  org: OrganizationPage
  posts: PostSummary[]
  page: number
  pages: number
  canPublish: boolean
  canManage: boolean
}) {
  return (
    <>
      {!org.isPublic ? (
        <p role="status" className="mb-4 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          This page is only visible to members of {org.name}.
          {canManage ? " Make it public from Manage so anyone can read it and its posts appear in News." : ""}
        </p>
      ) : null}

      <OrgAbout org={org} />

      <div className="mt-4 flex flex-wrap items-center gap-3 text-sm">
        <a href={`/org/${org.slug}/rss.xml`} className="font-medium underline">
          RSS feed
        </a>
        {canPublish ? (
          <Link href={`/org/${org.slug}/manage`} className="rounded-md border px-3 py-1.5 font-medium hover:bg-muted">
            {canManage ? "Manage page & posts" : "Write a post"}
          </Link>
        ) : null}
      </div>

      <section aria-labelledby="org-news" className="mt-8">
        <h2 id="org-news" className="text-xl font-semibold">
          News
        </h2>
        {posts.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">{org.name} has not published any posts yet.</p>
        ) : (
          <div className="mt-4 space-y-4">
            {posts.map((post) => (
              <OrgPostCard key={post.id} orgSlug={org.slug} post={post} />
            ))}
          </div>
        )}
        {pages > 1 ? (
          <nav aria-label="Pagination" className="mt-6 flex items-center justify-between text-sm">
            {page > 1 ? (
              <Link href={orgPageHref(org.slug, page - 1)} className="font-medium underline">
                ← Newer
              </Link>
            ) : (
              <span />
            )}
            <span className="text-muted-foreground">
              Page {page} of {pages}
            </span>
            {page < pages ? (
              <Link href={orgPageHref(org.slug, page + 1)} className="font-medium underline">
                Older →
              </Link>
            ) : (
              <span />
            )}
          </nav>
        ) : null}
      </section>
    </>
  )
}

/** One post: breadcrumb, draft notice, cover, title, date, author, body and Edit link. */
export function OrgPostView({ org, post, canEdit }: { org: OrganizationPage; post: PostDetail; canEdit: boolean }) {
  return (
    <>
      <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-sm text-muted-foreground">
        <OrgLogo name={org.name} logo={org.logo} size={24} />
        <Link href={`/org/${org.slug}`} className="underline">
          {org.name}
        </Link>
      </nav>

      {post.status === "draft" ? (
        <p role="status" className="mt-4 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          This post is a draft. Only people who can edit it see this page.
        </p>
      ) : null}

      <article className="mt-4">
        {post.coverImage ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={post.coverImage} alt="" className="mb-6 max-h-80 w-full rounded-xl object-cover" />
        ) : null}
        <h1 className="text-3xl font-semibold leading-tight sm:text-4xl">{post.title}</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {post.publishedAt ? <time dateTime={new Date(post.publishedAt * 1000).toISOString()}>{formatPostDate(post.publishedAt)}</time> : "Not published"}
          {" · "}
          {post.author.name}
        </p>
        <PostBody html={renderPostMarkdown(post.body)} className="mt-6" />
      </article>

      {canEdit ? (
        <p className="mt-8 text-sm">
          <Link href={`/org/${org.slug}/manage?post=${encodeURIComponent(post.slug)}`} className="font-medium underline">
            Edit this post
          </Link>
        </p>
      ) : null}
    </>
  )
}

/** What a client route shows while its fetch is out, or when it fails. */
export function OrgRouteStatus({ status, what }: { status: "loading" | "not-found" | "error"; what: "organization" | "post" }) {
  if (status === "loading") return <p className="text-sm text-muted-foreground">Loading…</p>
  if (status === "error") {
    return (
      <p role="alert" className="text-sm text-destructive">
        Couldn’t load this {what}. Check your connection and try again.
      </p>
    )
  }
  return (
    <div className="space-y-2">
      <h1 className="text-2xl font-semibold">{what === "post" ? "Post not found" : "Organization not found"}</h1>
      <p className="text-sm text-muted-foreground">
        {what === "post"
          ? "It may have been deleted or unpublished."
          : "There is no organization at this address, or its page is only visible to members. If you are one, sign in to see it."}
      </p>
    </div>
  )
}
