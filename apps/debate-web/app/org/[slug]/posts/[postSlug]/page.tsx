import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { getDBFromContext } from "@/lib/database/context"
import { getUserId } from "@/lib/auth/session"
import { getOrganizationPost, mayModifyPost, resolveOrganizationAccess } from "@/lib/organizations/blog-queries"
import { absoluteUrl } from "@/lib/seo/site-url"
import { jsonLd } from "@debate-ai/webview/components/organizations/OrgUi"
import { OrgPostView } from "@debate-ai/webview/components/organizations/OrgPages"

export const dynamic = "force-dynamic"

interface PageProps {
  params: Promise<{ slug: string; postSlug: string }>
}

async function load(slug: string, postSlug: string) {
  const db = await getDBFromContext()
  const userId = await getUserId().catch(() => null)
  const access = await resolveOrganizationAccess(db, slug, userId)
  if (!access) return null
  const post = await getOrganizationPost(db, access.org.id, postSlug)
  if (!post) return null
  const canEdit = !!userId && mayModifyPost(access, userId, post.author.id)
  if (post.status === "draft" && !canEdit) return null
  return { access, post, canEdit }
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug, postSlug } = await params
  const loaded = await load(slug, postSlug)
  if (!loaded) return { title: "Post not found", robots: { index: false, follow: false } }
  const { access, post } = loaded
  const { org } = access
  const title = `${post.title} | ${org.name}`
  const description = post.excerpt.slice(0, 300)
  const path = `/org/${org.slug}/posts/${post.slug}`
  const indexable = org.isPublic && post.status === "published"
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: {
      title: post.title,
      description,
      url: path,
      type: "article",
      siteName: org.name,
      ...(post.publishedAt ? { publishedTime: new Date(post.publishedAt * 1000).toISOString() } : {}),
      authors: [post.author.name],
      ...(post.coverImage ? { images: [post.coverImage] } : org.logo ? { images: [org.logo] } : {}),
    },
    twitter: { card: post.coverImage ? "summary_large_image" : "summary", title: post.title, description },
    robots: indexable ? undefined : { index: false, follow: false },
  }
}

export default async function OrganizationPostPage({ params }: PageProps) {
  const { slug, postSlug } = await params
  const loaded = await load(slug, postSlug)
  if (!loaded) notFound()
  const { access, post, canEdit } = loaded
  const { org } = access

  const structuredData = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: post.title,
    description: post.excerpt,
    url: absoluteUrl(`/org/${org.slug}/posts/${post.slug}`),
    ...(post.publishedAt ? { datePublished: new Date(post.publishedAt * 1000).toISOString() } : {}),
    dateModified: new Date(post.updatedAt * 1000).toISOString(),
    author: { "@type": "Person", name: post.author.name },
    publisher: { "@type": "Organization", name: org.name, url: absoluteUrl(`/org/${org.slug}`), ...(org.logo ? { logo: org.logo } : {}) },
    ...(post.coverImage ? { image: post.coverImage } : {}),
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(structuredData) }} />
      <OrgPostView org={org} post={post} canEdit={canEdit} />
    </main>
  )
}
