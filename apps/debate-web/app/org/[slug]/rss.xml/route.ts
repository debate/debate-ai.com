import { getDBFromContext } from "@/lib/database/context"
import { buildOrganizationRss } from "@debate-ai/webview/lib/organizations/blog"
import { listOrganizationPosts, resolveOrganizationAccess } from "@/lib/organizations/blog-queries"
import { siteOrigin } from "@/lib/seo/site-url"

/**
 * `GET /org/<slug>/rss.xml` — the organization's newest 30 published posts as
 * RSS 2.0. Only for public organizations: a feed reader has no session, so a
 * page that is members-only answers 404 here too.
 */
export const dynamic = "force-dynamic"

export async function GET(_req: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params
  const db = await getDBFromContext()
  const access = await resolveOrganizationAccess(db, slug, null)
  if (!access) return new Response("Not found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } })
  const posts = await listOrganizationPosts(db, access.org.id, { status: "published", limit: 30 })
  const xml = buildOrganizationRss(
    access.org,
    posts.map((post) => ({
      slug: post.slug,
      title: post.title,
      excerpt: post.excerpt,
      publishedAt: post.publishedAt ?? post.createdAt,
      authorName: post.author.name,
    })),
    siteOrigin(),
  )
  return new Response(xml, {
    headers: {
      "Content-Type": "application/rss+xml; charset=utf-8",
      "Cache-Control": "public, max-age=300, stale-while-revalidate=600",
    },
  })
}
