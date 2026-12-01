/**
 * @fileoverview Who receives the digest: accounts with a verified address, not
 * anonymous or banned, that have not switched the Digest category's Emails
 * toggle off (`user_settings.notification_preferences`; a missing preference
 * means on) and have not unsubscribed from all email.
 */

import { eq } from "drizzle-orm";
import { parseNotificationPreferences } from "@debate-ai/webview/lib/notifications/preferences";
import { ensureTableColumns } from "@/lib/database/ensure-columns";
import { user, userSettings } from "@/lib/database/schema";
import { listUnsubscribedEmails } from "@/lib/emails/unsubscribe";
import type { Database } from "@/lib/emails/tables";

export async function listDigestRecipients(db: Database): Promise<string[]> {
  await ensureTableColumns(db, userSettings);
  const rows = await db
    .select({
      email: user.email,
      verified: user.emailVerified,
      anonymous: user.isAnonymous,
      banned: user.banned,
      preferences: userSettings.notificationPreferences,
    })
    .from(user)
    .leftJoin(userSettings, eq(userSettings.userId, user.id));
  const unsubscribed = await listUnsubscribedEmails(db);

  const seen = new Set<string>();
  const out: string[] = [];
  for (const row of rows) {
    const email = row.email?.trim();
    if (!email || !row.verified || row.anonymous || row.banned) continue;
    const key = email.toLowerCase();
    if (seen.has(key) || unsubscribed.has(key)) continue;
    if (!parseNotificationPreferences(row.preferences).digest.emails) continue;
    seen.add(key);
    out.push(email);
  }
  return out;
}
