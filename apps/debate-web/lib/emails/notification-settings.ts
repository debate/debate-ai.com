/**
 * @fileoverview Settings → Notifications account prefs: push opt-in on
 * `user_settings.push_notifications_enabled`, the per-category Notices /
 * Emails switches in `user_settings.notification_preferences`, plus the email
 * unsubscribe status for the signed-in address.
 */

import { eq, inArray, sql } from "drizzle-orm";
import {
  NOTIFICATION_CATEGORIES,
  categoryForEmailKind,
  parseNotificationPreferences,
  serializeNotificationPreferences,
  type NotificationCategoryId,
  type NotificationPreferences,
} from "@debate-ai/webview/lib/notifications/preferences";
import { user, userSettings } from "@/lib/database/schema";
import type { getDBFromContext } from "@/lib/database/context";
import { ensureTableColumns } from "@/lib/database/ensure-columns";
import { describeError } from "@/lib/database/errors";
import { filterSubscribedEmails, isEmailUnsubscribed } from "./unsubscribe";

type Database = Awaited<ReturnType<typeof getDBFromContext>>;

export interface NotificationSettings {
  email: string;
  /** Opted out of every Debate AI email. */
  emailUnsubscribed: boolean;
  /**
   * OS/browser push preference: `true` enabled, `false` declined/off,
   * `null` never asked on this account.
   */
  pushEnabled: boolean | null;
  /** Per-category Notices / Emails switches (all on until changed). */
  preferences: NotificationPreferences;
}

/** Read the signed-in user's notification prefs. */
export async function getNotificationSettings(
  db: Database,
  userId: string,
  email: string,
): Promise<NotificationSettings> {
  await ensureTableColumns(db, userSettings);
  const [row] = await db
    .select({
      push: userSettings.pushNotificationsEnabled,
      preferences: userSettings.notificationPreferences,
    })
    .from(userSettings)
    .where(eq(userSettings.userId, userId))
    .limit(1);
  const raw = row?.push;
  const pushEnabled = raw === 1 ? true : raw === 0 ? false : null;
  return {
    email,
    emailUnsubscribed: await isEmailUnsubscribed(db, email),
    pushEnabled,
    preferences: parseNotificationPreferences(row?.preferences ?? null),
  };
}

/** The user's per-category switches (all on when never saved). */
export async function getNotificationPreferences(db: Database, userId: string): Promise<NotificationPreferences> {
  await ensureTableColumns(db, userSettings);
  const [row] = await db
    .select({ preferences: userSettings.notificationPreferences })
    .from(userSettings)
    .where(eq(userSettings.userId, userId))
    .limit(1);
  return parseNotificationPreferences(row?.preferences ?? null);
}

/** Persist the per-category switches (creates the settings row when missing). */
export async function saveNotificationPreferences(
  db: Database,
  userId: string,
  preferences: NotificationPreferences,
): Promise<void> {
  await ensureTableColumns(db, userSettings);
  const now = new Date();
  const json = serializeNotificationPreferences(preferences);
  await db
    .insert(userSettings)
    .values({ userId, notificationPreferences: json, createdAt: now, updatedAt: now })
    .onConflictDoUpdate({
      target: userSettings.userId,
      set: { notificationPreferences: json, updatedAt: now },
    });
}

/** `notifications.type` values in categories whose Notices switch is off for this user. */
export async function hiddenNoticeTypes(db: Database, userId: string): Promise<string[]> {
  const prefs = await getNotificationPreferences(db, userId);
  return NOTIFICATION_CATEGORIES.filter((category) => !prefs[category.id].notices).flatMap(
    (category) => category.noticeTypes as readonly string[],
  );
}

/**
 * Addresses (lowercased) of accounts that switched Emails off for `category`.
 * An address with no account has no preference, so it is never in the set.
 */
export async function emailsOptedOutOfCategory(
  db: Database,
  emails: readonly string[],
  category: NotificationCategoryId,
): Promise<Set<string>> {
  const out = new Set<string>();
  const wanted = [...new Set(emails.map((email) => email.trim().toLowerCase()).filter(Boolean))];
  if (wanted.length === 0) return out;
  try {
    await ensureTableColumns(db, userSettings);
    // Chunked to stay under D1's bound-parameter limit.
    for (let start = 0; start < wanted.length; start += 50) {
      const rows = await db
        .select({ email: user.email, preferences: userSettings.notificationPreferences })
        .from(user)
        .innerJoin(userSettings, eq(userSettings.userId, user.id))
        .where(inArray(sql`lower(${user.email})`, wanted.slice(start, start + 50)));
      for (const row of rows as { email: string; preferences: string | null }[]) {
        if (!parseNotificationPreferences(row.preferences)[category].emails) out.add(row.email.toLowerCase());
      }
    }
  } catch (error) {
    // No settings table yet means nobody has saved a preference. Any other
    // failure is rethrown so a mailing never goes out on unchecked choices.
    if (!/no such table/i.test(describeError(error))) throw error;
  }
  return out;
}

/**
 * Whether mail of `kind` to `email` may go out: not unsubscribed from all
 * email, and the account's Emails switch for that kind's category is on.
 * Sign-in links never come through here. Kinds outside every category and
 * addresses without an account are only subject to the global unsubscribe.
 */
export async function canEmailKind(db: Database, email: string, kind: string): Promise<boolean> {
  if (await isEmailUnsubscribed(db, email)) return false;
  const category = categoryForEmailKind(kind);
  if (!category) return true;
  return !(await emailsOptedOutOfCategory(db, [email], category)).has(email.trim().toLowerCase());
}

/** The addresses in `emails` that may receive mail of `kind`, in their original order. */
export async function filterEmailsForKind(db: Database, emails: readonly string[], kind: string): Promise<string[]> {
  const subscribed = await filterSubscribedEmails(db, emails);
  const category = categoryForEmailKind(kind);
  if (!category) return subscribed;
  const optedOut = await emailsOptedOutOfCategory(db, subscribed, category);
  return subscribed.filter((email) => !optedOut.has(email.trim().toLowerCase()));
}

/** Persist the push opt-in flag (creates the settings row when missing). */
export async function setPushNotificationsEnabled(
  db: Database,
  userId: string,
  enabled: boolean,
): Promise<void> {
  await ensureTableColumns(db, userSettings);
  const now = new Date();
  const value = enabled ? 1 : 0;
  await db
    .insert(userSettings)
    .values({ userId, pushNotificationsEnabled: value, createdAt: now, updatedAt: now })
    .onConflictDoUpdate({
      target: userSettings.userId,
      set: { pushNotificationsEnabled: value, updatedAt: now },
    });
}
