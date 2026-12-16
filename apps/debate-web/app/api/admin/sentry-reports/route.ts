import { NextResponse } from "next/server";
import { getAdminAccess } from "@/lib/auth/admin";
import {
  getSentryReportBucket,
  isSentryReportKey,
  SENTRY_REPORT_LATEST_KEY,
} from "@/lib/sentry/daily-report";

/**
 * Admin-only reader for the daily Sentry Markdown reports stored in the
 * `DB_BACKUPS` R2 bucket under `sentry-reports/`.
 *
 * GET — latest report (`sentry-reports/latest.md`)
 * GET ?key=sentry-reports/YYYY-MM-DD.md — a dated report
 */
export async function GET(request: Request) {
  const { isAdmin } = await getAdminAccess();
  if (!isAdmin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const bucket = getSentryReportBucket();
  if (!bucket) return NextResponse.json({ error: "R2 is not configured" }, { status: 503 });

  const key = new URL(request.url).searchParams.get("key")?.trim() || SENTRY_REPORT_LATEST_KEY;
  if (!isSentryReportKey(key)) {
    return NextResponse.json({ error: "Invalid sentry report key" }, { status: 400 });
  }

  const object = await bucket.get(key);
  if (!object) return NextResponse.json({ error: "Report not found" }, { status: 404 });

  return new Response(object.body, {
    headers: {
      "Content-Type": object.httpMetadata?.contentType ?? "text/markdown; charset=utf-8",
      "Content-Length": String(object.size),
      "Cache-Control": "no-store",
    },
  });
}
