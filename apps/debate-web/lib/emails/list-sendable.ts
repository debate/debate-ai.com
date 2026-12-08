/**
 * @fileoverview Premade React Email templates admins may send to a pasted or
 * saved list without writing a custom body — Welcome, and Welcome + digest.
 */

import {
  EMAIL_TEMPLATES_BY_ID,
  isListSendableEmailTemplate,
  type ListSendableEmailTemplate,
  type WelcomeDigestEmailProps,
} from "@debate-ai/emails";
import { renderEmail } from "@/lib/emails/render";
import { loadDigestContent, type DigestDeps } from "@/lib/digest/run";
import type { Database } from "@/lib/emails/tables";

export { isListSendableEmailTemplate, type ListSendableEmailTemplate };

/** Renders a list-sendable premade with live digest highlights when available. */
export async function renderListSendableEmail(
  template: ListSendableEmailTemplate,
  origin: string,
  db: Database | null,
): Promise<{ subject: string; html: string; text: string }> {
  if (template === "welcome") {
    return renderEmail("welcome", { baseUrl: origin });
  }

  const sample = EMAIL_TEMPLATES_BY_ID["welcome-digest"].sampleProps;
  let props: WelcomeDigestEmailProps = { ...sample, baseUrl: origin };

  if (db) {
    try {
      const stubRender: DigestDeps["render"] = async () => ({ subject: "", html: "", text: "" });
      const content = await loadDigestContent({ db, origin, render: stubRender }, null);
      if (content && content.formats.length > 0) {
        props = {
          baseUrl: origin,
          formats: content.formats.map((format) => ({
            id: format.id,
            label: format.label,
            rounds: format.rounds,
            files: format.files,
          })),
          periodLabel: content.periodLabel,
        };
      }
    } catch (error) {
      console.error("Falling back to sample welcome-digest props:", error);
    }
  }

  return renderEmail("welcome-digest", props);
}
