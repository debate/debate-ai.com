import type { Metadata } from "next"
import { getDBFromContext } from "@/lib/database/context"
import { getSchoolDirectoryEntry } from "@/lib/rankings/school-directory-store"

interface PageProps {
  params: Promise<{ team: string }>
}

/** `college-prep-yang-smith` → `College Prep Yang Smith`, for a page title when no name is stored. */
function handleTitle(handle: string): string {
  return handle
    .split("-")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ")
}

/**
 * A title, description and canonical `/@handle` URL per page, so each team and
 * school shows in search results under its own name instead of every one being
 * "Team Profile". The school directory names a school page; any other handle
 * (a team, or a school the directory lacks) is titled from its handle.
 */
export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const handle = decodeURIComponent((await params).team ?? "").replace(/^@/, "").toLowerCase()
  if (!handle) return { title: "Team Profile", description: "Debate team ranking stats and videos" }

  let school: Awaited<ReturnType<typeof getSchoolDirectoryEntry>> = null
  try {
    school = await getSchoolDirectoryEntry(await getDBFromContext(), handle)
  } catch {
    // No database (or no directory yet): fall back to a title from the handle.
  }

  const canonical = `/@${handle}`
  const level = school?.level === "college" ? "college" : school ? "high school" : null
  const title = `${school?.name ?? handleTitle(handle)} Debate`
  const description = school
    ? `${school.name} ${level} debate program: rankings, teams, tournament results, history and round videos.`
    : `${handleTitle(handle)} debate profile: rankings, ratings, tournament results and round videos.`
  return {
    title,
    description,
    alternates: { canonical },
    openGraph: { title, description, url: canonical, type: "profile" },
  }
}

export { default } from "@debate-ai/webview/routes/teams/[team]/page"
