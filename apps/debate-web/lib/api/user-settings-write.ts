import { and, eq, sql } from "drizzle-orm"
import type { getDBFromContext } from "@/lib/database/context"
import { userSettings } from "@/lib/database/schema"

/**
 * Writes the caller's `user_settings` row when some of the new values were
 * worked out from the stored ones (star one tool, add one preset, change one
 * editor setting).
 *
 * Reading a list, changing it and writing it back leaves a gap: two devices
 * that save at the same moment both start from the same list, and the second
 * write drops the first one's change while both are told it was saved. Here
 * the write only applies while every column it was worked out from still holds
 * what was read. If one doesn't, the row is read and the change worked out
 * again.
 *
 * The columns themselves are compared, not `updated_at`: that is stored in
 * whole seconds, and other routes write this row too, so it would both miss
 * real changes and refuse saves that touch different settings.
 *
 * @module lib/api/user-settings-write
 */

/** How many times a save is tried in all when other writes keep landing first. */
export const MAX_USER_SETTINGS_WRITE_ATTEMPTS = 5

export type UserSettingsRow = typeof userSettings.$inferSelect

export type UserSettingsKey = Exclude<keyof UserSettingsRow, "userId" | "createdAt" | "updatedAt">

export type UserSettingsPatch = Partial<Pick<UserSettingsRow, UserSettingsKey>>

export type UserSettingsPlan<Refusal> =
  | {
      patch: UserSettingsPatch
      /** The columns whose stored value `patch` was worked out from. The rest are plain replacements. */
      basedOn: readonly UserSettingsKey[]
    }
  /** The change can't apply to what is stored; nothing is written. */
  | { refusal: Refusal }

export type UserSettingsWriteResult<Refusal> =
  | { status: "saved"; row: UserSettingsRow }
  | { status: "refused"; refusal: Refusal }
  /** Other writes landed first on every attempt; nothing was written. */
  | { status: "busy" }

/**
 * `plan` is given the stored row (`undefined` when there is none) and is
 * called again for each attempt, so it must not keep state between calls.
 */
export async function writeUserSettings<Refusal = never>(
  db: Awaited<ReturnType<typeof getDBFromContext>>,
  userId: string,
  plan: (stored: UserSettingsRow | undefined) => UserSettingsPlan<Refusal>,
  now = new Date(),
): Promise<UserSettingsWriteResult<Refusal>> {
  for (let attempt = 0; attempt < MAX_USER_SETTINGS_WRITE_ATTEMPTS; attempt++) {
    const [stored]: UserSettingsRow[] = await db
      .select()
      .from(userSettings)
      .where(eq(userSettings.userId, userId))
      .limit(1)

    const planned = plan(stored)
    if ("refusal" in planned) return { status: "refused", refusal: planned.refusal }

    // `IS`, not `=`: a setting never saved is null, and null = null isn't true.
    const unchanged = planned.basedOn.map((key) => sql`${userSettings[key]} is ${stored?.[key] ?? null}`)
    const [row]: UserSettingsRow[] = await db
      .insert(userSettings)
      .values({ userId, ...planned.patch, createdAt: now, updatedAt: now })
      .onConflictDoUpdate({
        target: userSettings.userId,
        set: { ...planned.patch, updatedAt: now },
        setWhere: and(...unchanged),
      })
      .returning()
    if (row) return { status: "saved", row }
  }

  return { status: "busy" }
}
