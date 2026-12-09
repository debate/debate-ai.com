import { NextResponse, type NextRequest } from "next/server";
import { getAdminAccess } from "@/lib/auth/admin";
import { getCloudflareEmailStatus, probeCloudflareEmail } from "@/lib/emails/campaign";

/**
 * Admin debug for the Cloudflare Worker email provider — admins only.
 *
 * GET — `{ binding, from, ready, steps, workerHint, dashboard }`: whether this
 *   Worker has the `EMAIL` send_email binding and a step-by-step setup
 *   checklist (context → binding → send() → From → domain → test send). Never
 *   returns secrets; does not call Email Service.
 * POST — sends a one-line diagnostic message through the binding to the
 *   signed-in admin (or `{ to }` when provided) so an admin can verify the
 *   domain is onboarded. Returns `{ ok, to, messageId?, steps }` or
 *   `{ error, kind, fix, code?, docsUrl?, steps }`.
 */
const noStore = { "Cache-Control": "private, no-store" };

export async function GET() {
  const { isAdmin } = await getAdminAccess();
  if (!isAdmin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  return NextResponse.json(getCloudflareEmailStatus(), { headers: noStore });
}

export async function POST(req: NextRequest) {
  const { isAdmin, email } = await getAdminAccess();
  if (!isAdmin || !email) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const body = (await req.json().catch(() => null)) as { to?: unknown } | null;
  const to = typeof body?.to === "string" && body.to.trim() ? body.to.trim() : email;
  if (!to.includes("@")) {
    return NextResponse.json({ error: "Provide a valid email address." }, { status: 400 });
  }

  const result = await probeCloudflareEmail(to);
  if (!result.ok) {
    const status =
      result.kind === "binding-missing" || result.kind === "binding-invalid"
        ? 503
        : result.kind === "rate-limited"
          ? 429
          : 502;
    return NextResponse.json(
      {
        error: result.error,
        kind: result.kind,
        code: result.code,
        fix: result.fix,
        docsUrl: result.docsUrl,
        steps: result.steps,
      },
      { status, headers: noStore },
    );
  }
  return NextResponse.json(result, { headers: noStore });
}
