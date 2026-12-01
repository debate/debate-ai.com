import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { getDBFromContext } from "@/lib/database/context"
import { getUserId } from "@/lib/auth/session"
import { countPublishedPosts, listOrganizationPosts, resolveOrganizationAccess } from "@/lib/organizations/blog-queries"
import { absoluteUrl } from "@/lib/seo/site-url"
import { jsonLd, OrgAbout, OrgPostCard } from "../_components/org-ui"

/** Reads live tables and the viewer's session, so it is rendered per request. */
export const dynamic = "force-dynamic"

const PAGE_SIZE = 10

interface PageProps {
  params: Promise<{ slug: string }>
  searchParams: Promise<{ page?: string }>
}

async function load(slug: string) {
  const db = await getDBFromContext()
  const userId = await getUserId().catch(() => null)
  return { db, access: await resolveOrganizationAccess(db, slug, userId) }
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params
  const { access } = await load(slug)
  if (!access) return { title: "Organization not found", robots: { index: false, follow: false } }
  const { org } = access
  const title = `${org.name} | Debate AI`
  const description = (org.description || `News and updates from ${org.name} on Debate AI.`).slice(0, 300)
  const path = `/org/${org.slug}`
  return {
    title,
    description,
    alternates: { canonical: path, types: { "application/rss+xml": `${path}/rss.xml` } },
    openGraph: { title, description, url: path, type: "website", ...(org.logo ? { images: [org.logo] } : {}) },
    twitter: { card: "summary", title, description },
    robots: org.isPublic ? undefined : { index: false, follow: false },
  }
}

export default async function OrganizationPage({ params, searchParams }: PageProps) {
  const { slug } = await params
  const pageRaw = Number((await searchParams).page)
  const page = Number.isInteger(pageRaw) && pageRaw > 1 ? pageRaw : 1
  const { db, access } = await load(slug)
  if (!access) notFound()
  const { org } = access

  const [posts, total] = await Promise.all([
    listOrganizationPosts(db, org.id, { status: "published", limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE }),
    countPublishedPosts(db, org.id),
  ])
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  const structuredData = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: org.name,
    url: absoluteUrl(`/org/${org.slug}`),
    ...(org.logo ? { logo: org.logo } : {}),
    ...(org.description ? { description: org.description } : {}),
    ...(org.location ? { address: org.location } : {}),
    ...(org.website || org.links.length ? { sameAs: [org.website, ...org.links.map((link) => link.url)].filter(Boolean) } : {}),
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(structuredData) }} />

      {!org.isPublic ? (
        <p role="status" className="mb-4 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          This page is only visible to members of {org.name}.
          {access.canManage ? " Make it public from Manage so anyone can read it and its posts appear in News." : ""}
        </p>
      ) : null}

      <OrgAbout org={org} />

      <div className="mt-4 flex flex-wrap items-center gap-3 text-sm">
        <a href={`/org/${org.slug}/rss.xml`} className="font-medium underline">
          RSS feed
        </a>
        {access.canPublish ? (
          <Link href={`/org/${org.slug}/manage`} className="rounded-md border px-3 py-1.5 font-medium hover:bg-muted">
            {access.canManage ? "Manage page & posts" : "Write a post"}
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
              <Link href={page === 2 ? `/org/${org.slug}` : `/org/${org.slug}?page=${page - 1}`} className="font-medium underline">
                ← Newer
              </Link>
            ) : (
              <span />
            )}
            <span className="text-muted-foreground">
              Page {page} of {pages}
            </span>
            {page < pages ? (
              <Link href={`/org/${org.slug}?page=${page + 1}`} className="font-medium underline">
                Older →
              </Link>
            ) : (
              <span />
            )}
          </nav>
        ) : null}
      </section>
    </main>
  )
}
