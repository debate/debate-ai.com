"use client"

import { useEffect, useState } from "react"
import { useParams } from "next/navigation"
import { OrgPostView, OrgRouteStatus } from "../../components/organizations/OrgPages"
import { fetchOrganizationPost, type OrganizationPostResult } from "../../lib/organizations/client"

/**
 * One organization post (`/org/<slug>/posts/<postSlug>`) outside Next.
 *
 * The web app renders it on the server (`app/org/[slug]/posts/[postSlug]`);
 * here it comes from `GET /api/organizations/blog/<slug>/posts/<postSlug>`
 * with the session cookie, so an author still sees their draft.
 */
export default function OrgPostRoute() {
  const params = useParams<{ slug?: string; postSlug?: string }>()
  const slug = typeof params.slug === "string" ? params.slug : ""
  const postSlug = typeof params.postSlug === "string" ? params.postSlug : ""
  const [result, setResult] = useState<OrganizationPostResult | null>(null)

  useEffect(() => {
    let cancelled = false
    setResult(null)
    void fetchOrganizationPost(slug, postSlug).then((next) => {
      if (!cancelled) setResult(next)
    })
    return () => {
      cancelled = true
    }
  }, [slug, postSlug])

  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      {!result ? (
        <OrgRouteStatus status="loading" what="post" />
      ) : result.status !== "ok" ? (
        <OrgRouteStatus status={result.status} what="post" />
      ) : (
        <OrgPostView org={result.org} post={result.post} canEdit={result.canEdit} />
      )}
    </main>
  )
}
