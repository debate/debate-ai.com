import { NextResponse } from "next/server";
import {
  describeDocsEditWait,
  parseDocsEditSuggestion,
} from "@debate-ai/help-docs/lib/docs-edit-suggestions";
import { withRouteErrors } from "@/lib/api/route-errors";
import { getUserId } from "@/lib/auth/session";
import { getDBFromContext } from "@/lib/database/context";
import {
  docsEditSuggestionState,
  docsEditWaitSeconds,
  ensureDocsEditSuggestionsTable,
  hashClientAddress,
  insertDocsEditSuggestion,
  isPageFull,
} from "@/lib/docs-edit-suggestions/store";
import {
  emailAdminsOfDocsEditSuggestion,
  notifyAdminsOfDocsEditSuggestion,
} from "@/lib/docs-edit-suggestions/notify";
import { APP_ORIGIN } from "@debate-ai/webview/lib/config/site";

/** A request body past this is refused unread. */
const MAX_BODY_BYTES = 512 * 1024;

/**
 * Suggested edits for a docs or journal page, from the docs toolbar's
 * "Suggest edits" mode.
 *
 * POST { page, title?, original, proposed, note?, website? } — stores the
 * edit for the admin Docs edits tab, mirrors nothing client-side (the
 * browser keeps its own localStorage copy), and emails env admins. Open to
 * signed-out visitors. Each sender may send 5 an hour and 20 a day.
 * `website` is a honeypot.
 */
export const POST = withRouteErrors("POST /api/docs-edit-suggestions", async (request: Request) => {
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
    return NextResponse.json({ error: "That suggestion is too large." }, { status: 413 });
  }
  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) {
    return NextResponse.json({ error: "That suggestion is too large." }, { status: 413 });
  }
  let body: unknown = null;
  try {
    body = JSON.parse(raw);
  } catch {
    body = null;
  }

  const parsed = parseDocsEditSuggestion(body);
  if (!parsed.ok) {
    if (parsed.honeypot) return NextResponse.json({ ok: true });
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  const db = await getDBFromContext();
  await ensureDocsEditSuggestionsTable(db);

  const ip =
    request.headers.get("cf-connecting-ip") ??
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    null;
  const sender = {
    ipHash: await hashClientAddress(ip),
    userId: await getUserId().catch(() => null),
    userAgent: request.headers.get("user-agent"),
  };

  const wait = await docsEditWaitSeconds(db, sender);
  if (wait > 0) {
    return NextResponse.json(
      {
        error: `Thanks — you have sent a lot of suggestions. You can send more ${describeDocsEditWait(wait)}.`,
        retryAfter: wait,
      },
      { status: 429, headers: { "Retry-After": String(wait) } },
    );
  }

  const { page, proposed } = parsed.value;
  const state = await docsEditSuggestionState(db, page, proposed);
  if (state.duplicate) return NextResponse.json({ ok: true });
  if (isPageFull(state.pending)) {
    return NextResponse.json(
      { error: "This page already has several suggestions waiting for review. Try again later." },
      { status: 429, headers: { "Retry-After": "86400" } },
    );
  }

  const id = await insertDocsEditSuggestion(db, parsed.value, sender);

  const origin = request.headers.get("origin") || APP_ORIGIN;
  await Promise.all([
    emailAdminsOfDocsEditSuggestion({ suggestion: parsed.value, suggestionId: id, origin }),
    notifyAdminsOfDocsEditSuggestion(db, parsed.value),
  ]);

  return NextResponse.json({ ok: true, id });
});
