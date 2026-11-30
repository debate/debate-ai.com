/**
 * @fileoverview The Resend API key mail is sent with: the `RESEND_API_KEY`
 * (or `AUTH_RESEND_KEY`) env secret.
 */

import { getEnv } from "@/lib/env";

export type ResendKeySource = "env";

/** What `GET /api/admin/emails/campaign` reports about the Resend key. Never holds the key. */
export interface ResendKeyStatus {
  source: ResendKeySource | null;
}

function envKey(): string | null {
  return getEnv("RESEND_API_KEY")?.trim() || getEnv("AUTH_RESEND_KEY")?.trim() || null;
}

export function resendKeyStatus(): ResendKeyStatus {
  return { source: envKey() ? "env" : null };
}

export function resolveResendKey(): { key: string; source: ResendKeySource } | null {
  const key = envKey();
  return key ? { key, source: "env" } : null;
}
