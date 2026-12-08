import { NextRequest, NextResponse } from "next/server"
import { getDBFromContext } from "@/lib/database/context"
import { getUserId } from "@/lib/auth/session"
import { withRouteErrors } from "@/lib/api/route-errors"
import { resolveOrganizationAccess, saveOrganizationProfile } from "@/lib/organizations/blog-queries"
import { parseDescription, parseLocation, parseProfileLinks, parseWebUrl } from "@debate-ai/webview/lib/organizations/blog"

/**
 * An organization's homepage data (`/org/<slug>`).
 *
 * GET — the About section (name, logo, description, website, location,
 *   links, member count) and what the caller may do (`role`, `canPublish`,
 *   `canManage`). Public once an owner has made the page public; before that
 *   it answers 404 to everyone who is not a member, exactly like a
 *   missing organization.
 * PUT { description?, website?, location?, links?, logo?, isPublic?,
 *   membersCanPublish? } — owner/admin only. Saves the About section and the
 *   publishing switches; absent fields keep their value.
 */

type Context = { params: Promise<{ slug: string }> }

export const GET = withRouteErrors("GET /api/organizations/blog/[slug]", async (_req: NextRequest, context: Context) => {
  const { slug } = await context.params
  const db = await getDBFromContext()
  const userId = await getUserId().catch(() => null)
  const access = await resolveOrganizationAccess(db, slug, userId)
  if (!access) return NextResponse.json({ error: "No such organization." }, { status: 404 })
  const { org, role, canPublish, canManage } = access
  return NextResponse.json({ organization: org, viewer: { signedIn: !!userId, role, canPublish, canManage } })
})

export const PUT = withRouteErrors("PUT /api/organizations/blog/[slug]", async (req: NextRequest, context: Context) => {
  const { slug } = await context.params
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: "Sign in to edit the organization page." }, { status: 401 })

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 })
  }
  const raw = (body ?? {}) as Record<string, unknown>

  const db = await getDBFromContext()
  const access = await resolveOrganizationAccess(db, slug, userId)
  if (!access) return NextResponse.json({ error: "No such organization." }, { status: 404 })
  if (!access.canManage) {
    return NextResponse.json({ error: "Only an owner or admin can edit the organization page." }, { status: 403 })
  }
  const { org } = access

  const description = raw.description === undefined ? ({ ok: true, value: org.description } as const) : parseDescription(raw.description)
  const website = raw.website === undefined ? ({ ok: true, value: org.website } as const) : parseWebUrl(raw.website, "The website")
  const location = raw.location === undefined ? ({ ok: true, value: org.location } as const) : parseLocation(raw.location)
  const links = raw.links === undefined ? ({ ok: true, value: org.links } as const) : parseProfileLinks(raw.links)
  const logo = raw.logo === undefined ? ({ ok: true, value: undefined } as const) : parseWebUrl(raw.logo, "The logo")
  for (const part of [description, website, location, links, logo]) {
    if (!part.ok) return NextResponse.json({ error: part.error }, { status: 400 })
  }
  for (const key of ["isPublic", "membersCanPublish"] as const) {
    if (raw[key] !== undefined && typeof raw[key] !== "boolean") {
      return NextResponse.json({ error: `${key} must be true or false.` }, { status: 400 })
    }
  }

  await saveOrganizationProfile(db, org.id, {
    description: description.ok ? description.value : "",
    website: website.ok ? website.value : null,
    location: location.ok ? location.value : null,
    links: links.ok ? links.value : [],
    isPublic: (raw.isPublic as boolean | undefined) ?? org.isPublic,
    membersCanPublish: (raw.membersCanPublish as boolean | undefined) ?? org.membersCanPublish,
    logo: logo.ok ? logo.value : undefined,
  })
  const saved = await resolveOrganizationAccess(db, slug, userId)
  return NextResponse.json({ organization: saved?.org })
})
