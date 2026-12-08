import { NextResponse, type NextRequest } from "next/server";
import { LIST_SENDABLE_EMAIL_TEMPLATES } from "@debate-ai/emails";
import { getAdminAccess } from "@/lib/auth/admin";
import { getDBFromContext } from "@/lib/database/context";
import { batchSizeFor, isEmailProvider, tallyResults } from "@/lib/emails/bulk";
import {
  cloudflareTransport,
  deliverBatch,
  getCloudflareEmailBinding,
  resendTransport,
  type Transport,
} from "@/lib/emails/campaign";
import { getEmailList } from "@/lib/emails/lists";
import { isListSendableEmailTemplate, renderListSendableEmail } from "@/lib/emails/list-sendable";
import { renderCustomEmail } from "@/lib/emails/render";
import { getSavedTemplate } from "@/lib/emails/saved-templates";
import { resendKeyStatus, resolveResendKey } from "@/lib/emails/settings";
import { filterEmailsForKind } from "@/lib/emails/notification-settings";

/**
 * Sends a saved or premade template to a saved list, one batch per request so
 * the panel can show progress and each batch fits in one Worker request —
 * admins only.
 *
 * GET — `{ providers }`: whether each transport is ready (`resend`: a key is
 *   saved or in the env; `cloudflare`: the Worker has the `EMAIL` binding)
 *   and its `batchSize`. Also `{ premades }` for list-sendable React Email
 *   templates (Welcome, Welcome + digest).
 * POST { templateId | premadeTemplate, listId, provider, offset? } —
 *   sends the addresses `offset … offset + batchSize` of the list and returns
 *   `{ results, totals, total, nextOffset }`; `nextOffset` is `null` after the
 *   last batch. Each result is `sent`, `failed` or `skipped` (unsubscribed)
 *   with an `error` when not sent. Pass `premadeTemplate` for a built-in
 *   React Email (`welcome` / `welcome-digest`) instead of a saved draft.
 */
const noStore = { "Cache-Control": "no-store" };

export async function GET() {
  const { isAdmin } = await getAdminAccess();
  if (!isAdmin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const key = resendKeyStatus();
  return NextResponse.json(
    {
      providers: {
        resend: { ready: key.source !== null, batchSize: batchSizeFor("resend"), source: key.source },
        cloudflare: { ready: getCloudflareEmailBinding() !== null, batchSize: batchSizeFor("cloudflare") },
      },
      premades: LIST_SENDABLE_EMAIL_TEMPLATES.map((id) => ({
        id,
        name: id === "welcome" ? "Welcome" : "Welcome + digest",
        description:
          id === "welcome"
            ? "Greets a new account and links the tools most people start with."
            : "Welcome tools plus tip rounds and top files from the monthly digest.",
      })),
    },
    { headers: noStore },
  );
}

export async function POST(req: NextRequest) {
  const { isAdmin } = await getAdminAccess();
  if (!isAdmin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });

  const { templateId, premadeTemplate, listId, provider } = body;
  const offset = body.offset === undefined ? 0 : body.offset;
  const hasSaved = typeof templateId === "string";
  const hasPremade = isListSendableEmailTemplate(premadeTemplate);
  if ((!hasSaved && !hasPremade) || typeof listId !== "string") {
    return NextResponse.json({ error: "Choose a template and a list." }, { status: 400 });
  }
  if (hasSaved && hasPremade) {
    return NextResponse.json({ error: "Pass templateId or premadeTemplate, not both." }, { status: 400 });
  }
  if (!isEmailProvider(provider)) {
    return NextResponse.json({ error: 'provider must be "resend" or "cloudflare".' }, { status: 400 });
  }
  if (typeof offset !== "number" || !Number.isInteger(offset) || offset < 0) {
    return NextResponse.json({ error: "offset must be a non-negative integer." }, { status: 400 });
  }

  const db = await getDBFromContext();
  const list = await getEmailList(db, listId);
  if (!list) return NextResponse.json({ error: "List not found." }, { status: 404 });
  if (offset >= list.emails.length) {
    return NextResponse.json({ error: "offset is past the end of the list." }, { status: 400 });
  }

  let templateLabel = "";
  let kind = "campaign";
  let rendered: { subject: string; html: string; text: string };
  if (hasPremade) {
    const premade = premadeTemplate;
    templateLabel = premade;
    kind = premade;
    try {
      rendered = await renderListSendableEmail(premade, req.nextUrl.origin, db);
    } catch (error) {
      console.error(`Failed to render premade "${premade}":`, error);
      return NextResponse.json({ error: `Failed to render the "${premade}" email.` }, { status: 500 });
    }
  } else {
    if (typeof templateId !== "string") {
      return NextResponse.json({ error: "Choose a template and a list." }, { status: 400 });
    }
    const template = await getSavedTemplate(db, templateId);
    if (!template) return NextResponse.json({ error: "Template not found." }, { status: 404 });
    templateLabel = template.name;
    try {
      rendered = await renderCustomEmail({ subject: template.subject, body: template.body, baseUrl: req.nextUrl.origin });
    } catch (error) {
      console.error("Failed to render a saved template:", error);
      return NextResponse.json({ error: (error as Error)?.message || "Failed to render the email." }, { status: 500 });
    }
  }

  let transport: Transport;
  if (provider === "resend") {
    const resolved = resolveResendKey();
    if (!resolved) {
      return NextResponse.json(
        { error: "RESEND_API_KEY is not set, so no email can be sent." },
        { status: 503 },
      );
    }
    transport = resendTransport(resolved.key);
  } else {
    const binding = getCloudflareEmailBinding();
    if (!binding) {
      return NextResponse.json(
        {
          error:
            "The Cloudflare provider needs the Worker's EMAIL send_email binding (see wrangler.jsonc). Open Admin → Emails → Cloudflare Worker for the live checklist, then redeploy debate-ai-com and d-ebate-app.",
        },
        { status: 503 },
      );
    }
    transport = cloudflareTransport(binding);
  }

  const size = batchSizeFor(provider);
  const recipients = list.emails.slice(offset, offset + size);

  try {
    const results = await deliverBatch({
      recipients,
      rendered,
      origin: req.nextUrl.origin,
      transport,
      filterSubscribed: (emails) => filterEmailsForKind(db, emails, kind),
    });
    const totals = tallyResults(results);
    if (totals.failed > 0) console.error(`Bulk "${templateLabel}" email: ${totals.failed} of ${results.length} failed.`);
    const next = offset + recipients.length;
    return NextResponse.json(
      { results, totals, total: list.emails.length, nextOffset: next < list.emails.length ? next : null },
      { headers: noStore },
    );
  } catch (error) {
    console.error("Failed to send a bulk email batch:", error);
    return NextResponse.json({ error: (error as Error)?.message || "Failed to send the emails." }, { status: 500 });
  }
}
