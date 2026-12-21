import { NextResponse } from "next/server";
import { getDBFromContext } from "@/lib/database/context";
import { getSessionOrUnavailable } from "@/lib/auth/session";
import { withRouteErrors } from "@/lib/api/route-errors";
import { applyNotificationPreferencesPatch } from "@debate-ai/webview/lib/notifications/preferences";
import { getStaffAccess } from "@/lib/auth/admin";
import {
  getNotificationPreferences,
  getNotificationSettings,
  saveNotificationPreferences,
  setPushNotificationsEnabled,
} from "@/lib/emails/notification-settings";
import { resubscribeEmail, unsubscribeEmail } from "@/lib/emails/unsubscribe";

/**
 * Settings → Notifications.
 *
 * GET — email opt-out status, push preference and the per-category Notices /
 * Emails switches for the signed-in user (`staff` says whether to show the
 * moderator-only category).
 * PUT { emailUnsubscribed?, pushEnabled?, preferences? } — update any.
 * `preferences` is a partial `{ [categoryId]: { notices?, emails? } }`.
 *
 * A failed session lookup answers `503 busy` (try again), not 401, and saves
 * nothing; only a real sign-out answers 401.
 */
export const GET = withRouteErrors("GET /api/settings/notifications", async () => {
  const session = await getSessionOrUnavailable();
  if (!session) {
    return NextResponse.json({ error: "Sign in to load notification settings." }, { status: 401 });
  }
  const db = await getDBFromContext();
  const staff = (await getStaffAccess()).canEditContent;
  return NextResponse.json({
    notifications: await getNotificationSettings(db, session.user.id, session.user.email),
    staff,
  });
});

export const PUT = withRouteErrors("PUT /api/settings/notifications", async (request: Request) => {
  const session = await getSessionOrUnavailable();
  if (!session) {
    return NextResponse.json({ error: "Sign in to save notification settings." }, { status: 401 });
  }
  const body = (await request.json().catch(() => null)) as {
    emailUnsubscribed?: unknown;
    pushEnabled?: unknown;
    preferences?: unknown;
  } | null;
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const db = await getDBFromContext();
  if (body.preferences !== undefined) {
    const { value, errors } = applyNotificationPreferencesPatch(
      await getNotificationPreferences(db, session.user.id),
      body.preferences,
    );
    if (errors.length > 0) return NextResponse.json({ error: errors.join(" "), errors }, { status: 400 });
    await saveNotificationPreferences(db, session.user.id, value);
  }
  if (typeof body.emailUnsubscribed === "boolean") {
    if (body.emailUnsubscribed) await unsubscribeEmail(db, session.user.email, "settings");
    else await resubscribeEmail(db, session.user.email);
  }
  if (typeof body.pushEnabled === "boolean") {
    await setPushNotificationsEnabled(db, session.user.id, body.pushEnabled);
  }

  const staff = (await getStaffAccess()).canEditContent;
  return NextResponse.json({
    notifications: await getNotificationSettings(db, session.user.id, session.user.email),
    staff,
  });
});
