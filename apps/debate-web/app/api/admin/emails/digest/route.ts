import { NextResponse, type NextRequest } from "next/server";
import { getAdminAccess } from "@/lib/auth/admin";
import { getDBFromContext } from "@/lib/database/context";
import { renderEmail } from "@/lib/emails/render";
import { DIGEST_INTERVAL_DAYS } from "@/lib/digest/build";
import { defaultDigestTransport, previewDigest, sendTestDigest, type DigestDeps } from "@/lib/digest/run";
import { DIGEST_CRON } from "@/lib/digest/schedule";
import { setDigestEnabled } from "@/lib/digest/state";

/**
 * The biweekly digest's admin controls — admins only.
 *
 * GET — the preview of the next digest (`preview`: subject, html, plain text
 *   and how many items each section has, or `null` with `nothingNew` when the
 *   scheduled run would skip), whether scheduled sending is on, the last send,
 *   the next scheduled send and `canSend` (a mail provider is configured).
 * PATCH { enabled } — turns scheduled sending on or off. It is off until an
 *   admin turns it on.
 * POST — sends the digest as it stands to the signed-in admin's own address
 *   and nobody else. It never moves the last-sent time.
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
    const preview = await previewDigest(deps(await getDBFromContext(), req.nextUrl.origin));
    const { state, content, rendered } = preview;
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
        counts: content ? content.totals : { files: 0, videos: 0, drills: 0 },
        preview: rendered ? { subject: rendered.subject, html: rendered.html, text: rendered.text } : null,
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
    const outcome = await sendTestDigest(deps(await getDBFromContext(), req.nextUrl.origin), email);
    if (outcome.ok) return NextResponse.json({ ok: true, to: outcome.to }, { headers: noStore });
    const status = outcome.reason === "nothing-new" ? 409 : outcome.reason === "no-provider" ? 503 : 502;
    if (outcome.reason === "failed") console.error("Failed to send test digest:", outcome.message);
    return NextResponse.json({ error: outcome.message }, { status });
  } catch (error) {
    console.error("Failed to send test digest:", error);
    return NextResponse.json({ error: (error as Error)?.message ?? "Failed to send the test digest." }, { status: 500 });
  }
}
