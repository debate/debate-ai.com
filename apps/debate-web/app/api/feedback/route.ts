import { NextResponse } from "next/server";
import { describeFeedbackWait, parseFeedback } from "@debate-ai/webview/lib/feedback/feedback";
import { withRouteErrors } from "@/lib/api/route-errors";
import { getSession } from "@/lib/auth/session";
import { getDBFromContext } from "@/lib/database/context";
import {
  ensureFeedbackTable,
  feedbackWaitSeconds,
  hashClientAddress,
  insertFeedback,
} from "@/lib/feedback/store";

/**
 * Site feedback from the Settings footer's Feedback dialog.
 *
 * POST { message, type?, page?, email? } — stores the message for the admin
 * page's Feedback tab. `type` is `feedback` | `customer_support` | `tech_error`
 * (defaults to `feedback`). Guests must send `email`; signed-in callers omit
 * it and the account email is stored instead (a body email is ignored so it
 * cannot spoof another address). Open to signed-out visitors. One submission
 * an hour per client address, account and email address: a second one inside
 * the hour gets 429 with `retryAfter` (seconds) and a `Retry-After` header.
 */
export const POST = withRouteErrors("POST /api/feedback", async (request: Request) => {
  const parsed = parseFeedback(await request.json().catch(() => null));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const session = await getSession();
  const accountEmail = session?.user?.email?.trim().toLowerCase() || null;
  // Prefer the account address whenever the caller is signed in.
  const email = accountEmail ?? parsed.value.email;
  if (!email) {
    return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
  }

  const db = await getDBFromContext();
  await ensureFeedbackTable(db);

  const ip = request.headers.get("cf-connecting-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
  const sender = {
    ipHash: await hashClientAddress(ip),
    userId: session?.user?.id ?? null,
    userAgent: request.headers.get("user-agent"),
  };

  const wait = await feedbackWaitSeconds(db, email, sender);
  if (wait > 0) {
    return NextResponse.json(
      {
        error: `Thanks — we already have feedback from you this hour. You can send more ${describeFeedbackWait(wait)}.`,
        retryAfter: wait,
      },
      { status: 429, headers: { "Retry-After": String(wait) } },
    );
  }

  await insertFeedback(db, { ...parsed.value, email }, sender);
  return NextResponse.json({ ok: true });
});
