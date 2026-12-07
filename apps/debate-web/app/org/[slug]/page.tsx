import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { getDBFromContext } from "@/lib/database/context"
import { getUserId } from "@/lib/auth/session"
import { countPublishedPosts, listOrganizationPosts, resolveOrganizationAccess } from "@/lib/organizations/blog-queries"
import { absoluteUrl } from "@/lib/seo/site-url"
import { jsonLd } from "@debate-ai/webview/components/organizations/OrgUi"
import { OrgHomeView } from "@debate-ai/webview/components/organizations/OrgPages"
import { ORG_POSTS_PAGE_SIZE, orgPageCount, parseOrgPage } from "@debate-ai/webview/lib/organizations/client"

/** Reads live tables and the viewer's session, so it is rendered per request. */
export const dynamic = "force-dynamic"

const PAGE_SIZE = ORG_POSTS_PAGE_SIZE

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
  const page = parseOrgPage((await searchParams).page)
  const { db, access } = await load(slug)
  if (!access) notFound()
  const { org } = access

  const [posts, total] = await Promise.all([
    listOrganizationPosts(db, org.id, { status: "published", limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE }),
    countPublishedPosts(db, org.id),
  ])
  const pages = orgPageCount(total, PAGE_SIZE)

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

      <OrgHomeView org={org} posts={posts} page={page} pages={pages} canPublish={access.canPublish} canManage={access.canManage} />
    </main>
  )
}
