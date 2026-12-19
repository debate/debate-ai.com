/**
 * @fileoverview `/sitemap.xml` — the list of URLs on this site worth indexing.
 *
 * Uses Next's `sitemap` metadata-file convention rather than a route handler,
 * which is what makes the XML correct by construction: vinext's `sitemapToXml`
 * escapes every field, so a video whose title contains `&` or a tag that
 * contains `<` cannot produce a malformed document, and the response carries the
 * right content type and cache header without either being spelled out here.
 *
 * ## Where the URLs come from
 *
 * Four dynamic sources, handed to the pure builder in `lib/seo/sitemap.ts`:
 *
 * - **Videos** (`getVideoSitemapEntries`) — every video at its *canonical*
 *   path. The old `/videos/watch/<slug>` URLs this file used to list
 *   alongside them are permanent redirects and are deliberately gone.
 * - **Lecture categories** (`getVideoMeta`) — one page per category, so a
 *   category that empties out drops off the sitemap instead of lingering.
 * - **Docs pages** (`docsPageUrls`) — read from the same Fumadocs source the
 *   `/docs` routes render, so a page cannot be in the docs and missing here.
 * - **Authors** (`getAuthorSitemapEntries`) — one page per author cited in the
 *   References, from the committed authors snapshot.
 *
 * ## Why this is dynamic
 *
 * The library is a live table: a video is added, re-tagged or taken down
 * between crawls, and a sitemap frozen at build time would describe a site that
 * no longer exists. So the default export reads on every request, and vinext
 * serves the result as `public, max-age=0, must-revalidate` — an edge node
 * revalidates rather than serving a stale library for an hour.
 */

import type { MetadataRoute } from "next"
import { buildSitemap } from "@/lib/seo/sitemap"
import { getVideoMeta, getVideoSitemapEntries } from "@/lib/videos/video-repository"
import { getAuthorSitemapEntries } from "@/lib/authors/author-repository"
import { getDBFromContext } from "@/lib/database/context"
import { listOrganizationSitemapEntries } from "@/lib/organizations/blog-queries"
import { blogPageUrls, docsPageUrls } from "@debate-ai/help-docs/lib/fumadocs/sitemap-helper"

/** Read the library on each request rather than freezing it at build time. */
export const dynamic = "force-dynamic"

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [videos, meta] = await Promise.all([
    getVideoSitemapEntries(),
    getVideoMeta(),
  ])

  // The docs source is compiled into the bundle, so this reads an in-memory
  // index — but it is kept out of the `Promise.all` above so a failure here
  // costs the docs pages rather than the whole sitemap.
  let docsPages: string[] = []
  try {
    docsPages = docsPageUrls()
  } catch (error) {
    console.error("sitemap: docs page list failed", error)
  }

  // The product blog is its own Fumadocs collection, listed beside the docs.
  try {
    docsPages = [...docsPages, ...blogPageUrls()]
  } catch (error) {
    console.error("sitemap: blog page list failed", error)
  }

  // The authors come from the committed snapshot, kept out of the
  // `Promise.all` above for the same reason as the docs pages.
  let authorPages: { path: string }[] = []
  try {
    authorPages = await getAuthorSitemapEntries()
  } catch (error) {
    console.error("sitemap: author page list failed", error)
  }

  // Public organization pages and posts; a failure (the blog tables not
  // migrated yet, say) costs only these entries.
  let organizationPages: { path: string; lastModified?: Date }[] = []
  try {
    organizationPages = await listOrganizationSitemapEntries(await getDBFromContext())
  } catch (error) {
    console.error("sitemap: organization page list failed", error)
  }

  return buildSitemap({
    videos,
    lectureCategories: meta.lectureCategories.map((category) => category.key),
    docsPages,
    authors: authorPages,
    organizations: organizationPages,
  })
}
