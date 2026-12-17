"use client"

import { useEffect, useState } from "react"
import { useParams, useSearchParams } from "next/navigation"
import { OrgHomeView, OrgRouteStatus } from "../../components/organizations/OrgPages"
import { fetchOrganizationHome, parseOrgPage, type OrganizationHomeResult } from "../../lib/organizations/client"

/**
 * An organization's homepage (`/org/<slug>?page=<n>`) outside Next.
 *
 * The web app reads the organization, the viewer's role and the posts from D1
 * on the server (`app/org/[slug]/page.tsx`). A host without the Worker asks
 * `GET /api/organizations/blog/<slug>` and `…/posts?page=` for the same data
 * (with the session cookie, so members see a members-only page) and renders
 * the same `OrgHomeView`.
 */
export default function OrgHomeRoute() {
  const params = useParams<{ slug?: string }>()
  const slug = typeof params.slug === "string" ? params.slug : ""
  const page = parseOrgPage(useSearchParams()?.get("page"))
  const [result, setResult] = useState<OrganizationHomeResult | null>(null)

  useEffect(() => {
    let cancelled = false
    setResult(null)
    void fetchOrganizationHome(slug, page).then((next) => {
      if (!cancelled) setResult(next)
    })
    return () => {
      cancelled = true
    }
  }, [slug, page])

  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      {!result ? (
        <OrgRouteStatus status="loading" what="organization" />
      ) : result.status !== "ok" ? (
        <OrgRouteStatus status={result.status} what="organization" />
      ) : (
        <OrgHomeView
          org={result.org}
          posts={result.posts}
          page={result.page}
          pages={result.pages}
          canPublish={result.viewer.canPublish}
          canManage={result.viewer.canManage}
        />
      )}
    </main>
  )
}
