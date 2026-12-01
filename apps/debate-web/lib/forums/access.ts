/**
 * @fileoverview Who is reading the forum, and whether they moderate it.
 *
 * Moderation reuses the site's staff roles (`lib/auth/admin.ts`): admins from
 * the env allowlist and moderators granted from the admin panel may pin, lock,
 * move and delete any thread or reply, post in staff-only channels, and work
 * the report queue. Nothing forum-specific is granted anywhere else.
 *
 * @module lib/forums/access
 */

import { getStaffAccess } from "@/lib/auth/admin";
import { getUserId } from "@/lib/auth/session";

/** The result type the forum's write helpers share: a value, or an error with the HTTP status to answer it with. */
export type ForumResult<T> = { ok: true; value: T } | { ok: false; error: string; status: number };

export interface ForumAccess {
  userId: string | null;
  canModerate: boolean;
}

/**
 * The signed-in member and their moderation rights. A session or staff lookup
 * that throws reads as signed out / not staff: a public read must not fail on
 * it, and a write then answers 401 or 403 rather than 500.
 */
export async function getForumAccess(): Promise<ForumAccess> {
  const userId = await getUserId().catch(() => null);
  if (!userId) return { userId: null, canModerate: false };
  const staff = await getStaffAccess().catch(() => null);
  return { userId, canModerate: staff?.canEditContent === true };
}
