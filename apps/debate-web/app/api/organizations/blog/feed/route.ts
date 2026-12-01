import { NextRequest, NextResponse } from "next/server"
import { getDBFromContext } from "@/lib/database/context"
import { withRouteErrors } from "@/lib/api/route-errors"
import { listNetworkPosts } from "@/lib/organizations/blog-queries"

/**
 * `GET /api/organizations/blog/feed?limit=` — the newest published posts from
 * every organization whose owner has made its page public, newest first, each
 * with the organization's name, slug and logo. Public; it feeds the
 * Organizations source of the News tab on `/news`.
 */
const DEFAULT_LIMIT = 8
const MAX_LIMIT = 30

export const GET = withRouteErrors("GET /api/organizations/blog/feed", async (req: NextRequest) => {
  const raw = Number(req.nextUrl.searchParams.get("limit"))
  const limit = Number.isInteger(raw) && raw > 0 ? Math.min(raw, MAX_LIMIT) : DEFAULT_LIMIT
  const db = await getDBFromContext()
  const posts = await listNetworkPosts(db, limit)
  return NextResponse.json({ posts }, { headers: { "Cache-Control": "public, max-age=60, stale-while-revalidate=300" } })
})
