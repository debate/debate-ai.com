"use client"

import { useParams } from "next/navigation"
import { OrgManager } from "../../components/organizations/OrgManager"

/**
 * An organization's publishing desk (`/org/<slug>/manage`) outside Next. The
 * desk is already a client component that talks only to
 * `/api/organizations/blog/<slug>`, so both hosts mount it as is.
 */
export default function OrgManageRoute() {
  const params = useParams<{ slug?: string }>()
  const slug = typeof params.slug === "string" ? params.slug : ""
  return <OrgManager slug={slug} />
}
