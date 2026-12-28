/**
 * @fileoverview Who may manage a school page: its owners (users with an
 * approved claim on it) and staff (admins and moderators).
 *
 * @module lib/school-claims/access
 */

import { getModeratorRole, isAdminEmail } from "@/lib/auth/admin"
import { getSessionOrUnavailable } from "@/lib/auth/session"
import { getDBFromContext } from "@/lib/database/context"
import { isSchoolOwner } from "./queries"

/** What {@link schoolManager} answers. */
export interface SchoolViewer {
  userId: string | null
  isStaff: boolean
  canManage: boolean
}

/**
 * The viewer's id, whether they are staff, and whether they may manage `slug`.
 *
 * Staff rights are read from the same session (as `getStaffAccess` would), so
 * there is one lookup to fail rather than two.
 *
 * @throws {SessionUnavailableError} When the session lookup itself failed, so
 *   an owner's request answers `503 busy` rather than "only owners can".
 */
export async function schoolManager(slug: string): Promise<SchoolViewer> {
  const session = await getSessionOrUnavailable()
  const userId = session?.user?.id ?? null
  const email = session?.user?.email?.toLowerCase() ?? null
  const isStaff = isAdminEmail(email) || (!!email && (await getModeratorRole(email)) === "moderator")
  const isOwner = userId ? await isSchoolOwner(await getDBFromContext(), userId, slug) : false
  return { userId, isStaff, canManage: isOwner || isStaff }
}

/**
 * {@link schoolManager} for the public page read: when the session lookup
 * fails the viewer is a visitor, so the school page still loads.
 */
export async function schoolViewerOrVisitor(slug: string): Promise<SchoolViewer> {
  try {
    return await schoolManager(slug)
  } catch (error) {
    if (error instanceof Error && error.name === "SessionUnavailableError") {
      return { userId: null, isStaff: false, canManage: false }
    }
    throw error
  }
}
