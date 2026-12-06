import { NextResponse, type NextRequest } from "next/server";
import { MAX_BULK_RECIPIENTS, parseRecipientList } from "@debate-ai/webview/lib/admin/email-recipients";
import { getAdminAccess } from "@/lib/auth/admin";
import { getDBFromContext } from "@/lib/database/context";
import { renderEmail } from "@/lib/emails/render";
import { DIGEST_INTERVAL_DAYS } from "@/lib/digest/build";
import { listDigestRecipientDetails } from "@/lib/digest/recipients";
import { defaultDigestTransport, previewDigest, sendTestDigest, type DigestDeps } from "@/lib/digest/run";
import { DIGEST_CRON } from "@/lib/digest/schedule";
import { setDigestEnabled } from "@/lib/digest/state";

/**
 * The weekly digest's admin controls — admins only.
 *
 * GET — the preview of the next digest (`preview`: subject, html, plain text
 *   and how many items each section has, or `null` with `nothingNew` when the
 *   scheduled run would skip), eligible opted-in recipients, whether scheduled
 *   sending is on, the last send, the next scheduled send and `canSend` (a
 *   mail provider is configured).
 * PATCH { enabled } — turns scheduled sending on or off. It is off until an
 *   admin turns it on.
 * POST { recipients } — sends the digest as it stands to the given addresses
 *   (checkbox-selected users plus any extra addresses). It never moves the
 *   last-sent time. Subjects are prefixed with `[Test]`.
 */
const noStore = { "Cache-Control": "no-store" };

const iso = (ms: number | null) => (ms === null ? null : new Date(ms).toISOString());

function deps(db: DigestDeps["db"], origin: string): DigestDeps {
  return { db, origin, render: (props) => renderEmail("digest", props) };
}

export async function GET(req: NextRequest) {
  const { isAdmin } = await getAdminAccess();
  if (!isAdmin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  try {
    const db = await getDBFromContext();
    const preview = await previewDigest(deps(db, req.nextUrl.origin));
    const { state, content, rendered } = preview;
    const recipients = await listDigestRecipientDetails(db);
    return NextResponse.json(
      {
        enabled: state.enabled,
        lastSentAt: iso(state.lastSentAt),
        lastRunAt: iso(state.lastRunAt),
        lastStatus: state.lastStatus,
        lastRecipientCount: state.lastRecipientCount,
        nextSendAt: iso(preview.nextSendAt),
        schedule: { cron: DIGEST_CRON, intervalDays: DIGEST_INTERVAL_DAYS },
        canSend: defaultDigestTransport() !== null,
        nothingNew: content === null,
        since: iso(content?.sinceMs ?? state.lastSentAt),
        counts: content ? content.totals : { files: 0, videos: 0, rounds: 0, drills: 0 },
        preview: rendered ? { subject: rendered.subject, html: rendered.html, text: rendered.text } : null,
        recipients,
      },
      { headers: noStore },
    );
  } catch (error) {
    console.error("Failed to build the digest preview:", error);
    return NextResponse.json(
      { error: `Failed to build the digest preview: ${(error as Error)?.message ?? String(error)}` },
      { status: 500 },
    );
  }
}

export async function PATCH(req: NextRequest) {
  const { isAdmin, email } = await getAdminAccess();
  if (!isAdmin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const body = (await req.json().catch(() => null)) as { enabled?: unknown } | null;
  if (typeof body?.enabled !== "boolean") {
    return NextResponse.json({ error: "Provide enabled as true or false." }, { status: 400 });
  }
  await setDigestEnabled(await getDBFromContext(), body.enabled, email);
  return NextResponse.json({ ok: true, enabled: body.enabled }, { headers: noStore });
}

export async function POST(req: NextRequest) {
  const { isAdmin, email } = await getAdminAccess();
  if (!isAdmin || !email) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  try {
    const body = (await req.json().catch(() => null)) as { recipients?: unknown } | null;
    const raw = body?.recipients;
    const isStringArray = Array.isArray(raw) && raw.every((entry) => typeof entry === "string");
    // Empty body / missing recipients → the signed-in admin only (legacy "Send test to me").
    const source: string | string[] = raw === undefined || raw === null ? [email] : isStringArray ? (raw as string[]) : typeof raw === "string" ? raw : [];
    if (!isStringArray && typeof raw !== "string" && raw !== undefined && raw !== null) {
      return NextResponse.json({ error: "Provide recipients as a list of addresses." }, { status: 400 });
    }
    const { valid, invalid } = parseRecipientList(source);
    if (invalid.length > 0) {
      return NextResponse.json(
        {
          error: `Not email addresses: ${invalid.slice(0, 10).join(", ")}${invalid.length > 10 ? "…" : ""}`,
          invalid,
        },
        { status: 400 },
      );
    }
    if (valid.length === 0) {
      return NextResponse.json({ error: "Select at least one recipient." }, { status: 400 });
    }
    if (valid.length > MAX_BULK_RECIPIENTS) {
      return NextResponse.json(
        { error: `At most ${MAX_BULK_RECIPIENTS} addresses per send (got ${valid.length}).` },
        { status: 400 },
      );
    }

    const outcome = await sendTestDigest(deps(await getDBFromContext(), req.nextUrl.origin), valid);
    if (outcome.ok) {
      return NextResponse.json(
        { ok: true, to: outcome.to, sent: outcome.sent, failed: outcome.failed },
        { headers: noStore },
      );
    }
    const status =
      outcome.reason === "nothing-new"
        ? 409
        : outcome.reason === "no-provider"
          ? 503
          : outcome.reason === "no-recipients"
            ? 400
            : 502;
    if (outcome.reason === "failed") console.error("Failed to send test digest:", outcome.message);
    return NextResponse.json({ error: outcome.message }, { status });
  } catch (error) {
    console.error("Failed to send test digest:", error);
    return NextResponse.json({ error: (error as Error)?.message ?? "Failed to send the test digest." }, { status: 500 });
  }
}
