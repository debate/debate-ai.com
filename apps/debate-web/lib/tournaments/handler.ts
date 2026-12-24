/**
 * The tournaments API (packages/tournaments/debate-tournaments — upstream Tabroom's public
 * `/rest` and `/pages` routes running on D1), wired to this app's database and
 * session. Mounted at `/api/tabroom` by `app/api/tabroom/[...path]/route.ts`.
 *
 * Tabroom's tables live in the app's own D1 database (`debate_db`, migrated by
 * `.github/scripts/migrate-d1.ts` from the package's generated `migrations/` when
 * present), unless a separate `tabroom_db` binding is configured, which then
 * takes precedence. In local development the libSQL file database stands in for D1.
 */

import { createTournamentsHandler, d1FromLibsql, type D1DatabaseLike } from "@debate-ai/tournaments/server"
import { getCloudflareContext } from "@/lib/database/context"
import { sessionedD1 } from "@/lib/database/d1-session"
import { getSession } from "@/lib/auth/session"
import { withPublicTabroomCache } from "@/lib/tournaments/public-cache"

declare const __USE_LIBSQL__: boolean

export const TABROOM_API_BASE = "/api/tabroom"

export async function getTabroomD1(): Promise<D1DatabaseLike> {
  const env = getCloudflareContext()?.env
  const binding = (env?.tabroom_db ?? env?.debate_db) as D1Database | undefined
  if (binding) return sessionedD1(binding) as unknown as D1DatabaseLike

  if (typeof __USE_LIBSQL__ !== "undefined" && !__USE_LIBSQL__) {
    throw new Error("D1 database binding 'debate_db' not found in Cloudflare Workers context")
  }
  // Local development only; tree-shaken from the Workers build.
  const { getLibSQLDB } = await import("@/lib/database/libsql")
  const db = await getLibSQLDB()
  return d1FromLibsql(db.$client)
}

const handleTabroomRequestUncached = createTournamentsHandler({
  basePath: TABROOM_API_BASE,
  getDb: getTabroomD1,
  getUser: async () => {
    const session = await getSession()
    return session ? { email: session.user.email, name: session.user.name } : null
  },
  cacheControl: "public, max-age=60, s-maxage=300",
})

export async function handleTabroomRequest(request: Request): Promise<Response> {
  return withPublicTabroomCache(request, handleTabroomRequestUncached)
}
