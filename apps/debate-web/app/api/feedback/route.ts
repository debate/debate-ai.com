import { NextResponse } from "next/server";
import {
  describeFeedbackWait,
  parseFeedback,
} from "@debate-ai/webview/lib/feedback/feedback";
import { FEEDBACK_RECORDING_FIELD } from "@debate-ai/webview/lib/feedback/screen-recording";
import { withRouteErrors } from "@/lib/api/route-errors";
import { getSession } from "@/lib/auth/session";
import { getDBFromContext } from "@/lib/database/context";
import { putFeedbackRecording } from "@/lib/feedback/recording-storage";
import {
  ensureFeedbackTable,
  feedbackWaitSeconds,
  hashClientAddress,
  insertFeedback,
} from "@/lib/feedback/store";

/**
 * Site feedback from the Settings footer's Feedback dialog.
 *
 * POST JSON `{ message, type?, page?, email? }` — text-only submission.
 * POST multipart — same fields plus optional `recording` (WebM/MP4 screen
 * capture). Guests must send `email`; signed-in callers omit it and the
 * account email is stored instead. Open to signed-out visitors. One
 * submission an hour per client address, account and email address: a second
 * one inside the hour gets 429 with `retryAfter` (seconds) and a
 * `Retry-After` header.
 *
 * When a recording is attached and the `ROUND_RECORDINGS` R2 bucket is bound,
 * the file is stored under `site-feedback/` and the row keeps `recording_key`.
 * If R2 is unbound the text still saves and the response includes
 * `recordingStored: false` (documented fallback — no new bucket required).
 */
export const POST = withRouteErrors("POST /api/feedback", async (request: Request) => {
  const contentType = request.headers.get("content-type") ?? "";
  let body: unknown = null;
  let recordingFile: File | null = null;

  if (contentType.includes("multipart/form-data")) {
    const form = await request.formData().catch(() => null);
    if (!form) return NextResponse.json({ error: "Send your feedback." }, { status: 400 });
    const field = (name: string) => {
      const value = form.get(name);
      return typeof value === "string" ? value : "";
    };
    body = {
      email: field("email"),
      message: field("message"),
      type: field("type"),
      page: field("page"),
    };
    const file = form.get(FEEDBACK_RECORDING_FIELD);
    recordingFile = file instanceof File && file.size > 0 ? file : null;
  } else {
    body = await request.json().catch(() => null);
  }

  const parsed = parseFeedback(body);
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

  const ip =
    request.headers.get("cf-connecting-ip") ??
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    null;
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

  let recordingKey: string | null = null;
  let recordingStored: boolean | undefined;
  if (recordingFile) {
    const bytes = await recordingFile.arrayBuffer();
    const stored = await putFeedbackRecording(bytes, recordingFile.type || "video/webm");
    if ("error" in stored) {
      return NextResponse.json({ error: stored.error }, { status: stored.status });
    }
    if ("skipped" in stored) {
      recordingStored = false;
    } else {
      recordingKey = stored.key;
      recordingStored = true;
    }
  }

  await insertFeedback(db, { ...parsed.value, email }, sender, undefined, recordingKey);
  return NextResponse.json(
    recordingStored === undefined ? { ok: true } : { ok: true, recordingStored },
  );
});
