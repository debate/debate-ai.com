/**
 * @fileoverview `/profiles/sitemap.xml` — every team and school page
 * (`/@<handle>`), so Google can find them.
 *
 * A second sitemap beside `/sitemap.xml` rather than more rows in it: there
 * are thousands of team and school pages, and one file may hold at most
 * 50,000 URLs. `app/robots.ts` names both files.
 *
 * Handles come from `lib/seo/profile-sitemap-sources.ts` (current rankings,
 * the daily school directory, the HS tournament archive); the pure builder is
 * `buildProfileSitemap` in `lib/seo/sitemap.ts`.
 */

import type { MetadataRoute } from "next"
import { getDBFromContext } from "@/lib/database/context"
import { buildProfileSitemap } from "@/lib/seo/sitemap"
import { listProfileSitemapHandles } from "@/lib/seo/profile-sitemap-sources"

/** Rankings and the directory change daily; read them on each request. */
export const dynamic = "force-dynamic"

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  let db: Awaited<ReturnType<typeof getDBFromContext>> | null = null
  try {
    db = await getDBFromContext()
  } catch (error) {
    console.error("profile sitemap: no database", error)
  }
  return buildProfileSitemap(await listProfileSitemapHandles(db))
}
