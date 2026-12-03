/**
 * @fileoverview Email (and optional in-app) notice when a reader submits a
 * docs page edit suggestion. Email failure never fails the submission.
 *
 * @module lib/docs-edit-suggestions/notify
 */
import { inArray } from "drizzle-orm";
import { Resend } from "resend";
import { APP_EMAIL, APP_NAME, APP_ORIGIN } from "@debate-ai/webview/lib/config/site";
import type { DocsEditSuggestionInput } from "@debate-ai/help-docs/lib/docs-edit-suggestions";
import { getAdminEmails } from "@/lib/auth/admin";
import type { getDBFromContext } from "@/lib/database/context";
import { notifications, user } from "@/lib/database/schema";
import { getEnv } from "@/lib/env";

type Database = Awaited<ReturnType<typeof getDBFromContext>>;

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}

/** Admin review link for the Docs edits queue. */
export function docsEditAdminUrl(origin: string = APP_ORIGIN): string {
  return new URL("/admin#content/docs-edits", origin).toString();
}

/**
 * Emails every env-listed admin that a docs edit suggestion is waiting.
 * Without a Resend key (local dev) the notice is logged instead. Never throws.
 */
export async function emailAdminsOfDocsEditSuggestion(input: {
  suggestion: DocsEditSuggestionInput;
  suggestionId: string;
  origin?: string;
}): Promise<"emailed" | "logged" | "none"> {
  try {
    const admins = getAdminEmails();
    if (admins.length === 0) return "none";

    const reviewUrl = docsEditAdminUrl(input.origin ?? APP_ORIGIN);
    const title = input.suggestion.title || input.suggestion.page;
    const subject = `Docs edit suggestion: ${title}`;
    const preview = input.suggestion.proposed.slice(0, 400);
    const note = input.suggestion.note
      ? `<p><strong>Note:</strong> ${escapeHtml(input.suggestion.note)}</p>`
      : "";
    const html = [
      `<p>A reader suggested edits to <strong>${escapeHtml(title)}</strong> (<code>${escapeHtml(input.suggestion.page)}</code>).</p>`,
      note,
      `<p><strong>Proposed text (preview):</strong></p>`,
      `<pre style="white-space:pre-wrap;font-family:ui-monospace,monospace;font-size:12px;background:#f6f6f6;padding:12px;border-radius:6px">${escapeHtml(preview)}${input.suggestion.proposed.length > 400 ? "…" : ""}</pre>`,
      `<p><a href="${escapeHtml(reviewUrl)}">Review in the admin panel</a></p>`,
    ].join("");

    const resendKey = getEnv("RESEND_API_KEY") || getEnv("AUTH_RESEND_KEY");
    if (!resendKey) {
      console.log(`[dev] Docs edit suggestion ${input.suggestionId} for admins ${admins.join(", ")}: ${subject}`);
      return "logged";
    }

    await new Resend(resendKey).emails.send({
      from: `${APP_NAME} <${APP_EMAIL}>`,
      to: admins,
      subject,
      html,
    });
    return "emailed";
  } catch (error) {
    console.error("Failed to email admins about a docs edit suggestion:", error);
    return "none";
  }
}

/**
 * In-app ping for admins who have accounts. Never throws; email is the
 * primary notice and this is a convenience.
 */
export async function notifyAdminsOfDocsEditSuggestion(
  db: Database,
  suggestion: DocsEditSuggestionInput,
): Promise<number> {
  try {
    const emails = getAdminEmails();
    if (emails.length === 0) return 0;
    const recipients = await db.select({ id: user.id }).from(user).where(inArray(user.email, emails));
    if (recipients.length === 0) return 0;
    const title = suggestion.title || suggestion.page;
    await db.insert(notifications).values(
      recipients.map((recipient: { id: string }) => ({
        userId: recipient.id,
        type: "docs_edit_suggestion",
        title: `Docs edit: ${title}`,
        body: suggestion.note
          ? suggestion.note.slice(0, 300)
          : `A reader suggested edits on ${suggestion.page}.`,
        link: "/admin#content/docs-edits",
        createdAt: new Date(),
      })),
    );
    return recipients.length;
  } catch (error) {
    console.error("Failed to notify admins of a docs edit suggestion:", error);
    return 0;
  }
}
