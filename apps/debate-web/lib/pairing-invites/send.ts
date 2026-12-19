/**
 * @fileoverview Invite every participant in a matched pairing to a debate,
 * using the same notification + Resend pattern as `POST /api/rounds/invite`.
 * An email goes out only when an address is present.
 */

import { Resend } from "resend";
import { inArray } from "drizzle-orm";
import { getEnv } from "@/lib/env";
import { notifications, user } from "@/lib/database/schema";
import { APP_EMAIL, APP_NAME } from "@debate-ai/webview/lib/config/site";
import { renderEmail } from "@/lib/emails/render";
import type { getDBFromContext } from "@/lib/database/context";
import type { PairingParticipant } from "./pairings";

type Database = Awaited<ReturnType<typeof getDBFromContext>>;

export interface PairingInviteMail {
  to: string;
  inviterName: string;
  tournamentName: string;
  roundLevel: string | null;
  link: string;
}

export type PairingInviteMailer = (mail: PairingInviteMail) => Promise<boolean>;

export interface InviteParticipantsInput {
  db: Database;
  watcher: { id: string; name: string; email: string };
  tournamentName: string;
  roundLevel: string | null;
  participants: readonly PairingParticipant[];
  mailer?: PairingInviteMailer;
  now?: Date;
}

export interface InviteParticipantsResult {
  invited: PairingParticipant[];
  notified: string[];
  emailed: string[];
  skippedEmail: string[];
}

const DEBATE_LINK = "/debate";

async function defaultMailer(mail: PairingInviteMail): Promise<boolean> {
  const resendKey = getEnv("RESEND_API_KEY") || getEnv("AUTH_RESEND_KEY");
  if (!resendKey) {
    console.log(`[dev] Pairing invite for ${mail.to}: ${mail.tournamentName}`);
    return false;
  }
  const invite = await renderEmail("round-invite", {
    inviterName: mail.inviterName,
    tournamentName: mail.tournamentName,
    roundLevel: mail.roundLevel,
    link: mail.link,
  }).catch((error) => {
    console.error("Failed to render the pairing invite email", error);
    return null;
  });
  if (!invite) return false;
  const { applyUnsubscribeUrl, unsubscribeUrlFor } = await import("@/lib/emails/unsubscribe");
  const { canEmailKind } = await import("@/lib/emails/notification-settings");
  const { getDBFromContext } = await import("@/lib/database/context");
  const db = await getDBFromContext().catch(() => null);
  if (db && !(await canEmailKind(db, mail.to, "round-invite"))) return false;
  const origin = "https://debate-ai.com";
  const unsub = unsubscribeUrlFor(mail.to, origin);
  const resend = new Resend(resendKey);
  const { error } = await resend.emails.send({
    from: `${APP_NAME} <${APP_EMAIL}>`,
    to: mail.to,
    subject: invite.subject,
    html: applyUnsubscribeUrl(invite.html, unsub),
    text: applyUnsubscribeUrl(invite.text, unsub),
    headers: { "List-Unsubscribe": `<${unsub}>` },
  });
  return !error;
}

/**
 * Invites each participant. Registered accounts get a `round_invite`
 * notification; anyone with an email is mailed. Participants without an
 * address are still invited (they appear in `invited`) but are not mailed.
 */
export async function invitePairingParticipants(input: InviteParticipantsInput): Promise<InviteParticipantsResult> {
  const watcherEmail = input.watcher.email.trim().toLowerCase();
  const invited = input.participants.filter((participant) => participant.email !== watcherEmail);
  const emails = [...new Set(invited.map((participant) => participant.email).filter((email): email is string => Boolean(email)))];

  const matchedUsers =
    emails.length === 0
      ? []
      : await input.db
          .select({ id: user.id, email: user.email })
          .from(user)
          .where(inArray(user.email, emails));

  const notified: string[] = [];
  const emailed: string[] = [];
  const skippedEmail: string[] = [];
  const now = input.now ?? new Date();
  const roundBody = input.roundLevel?.trim()
    ? `${input.tournamentName} — ${input.roundLevel.trim()}`
    : input.tournamentName;

  for (const match of matchedUsers) {
    if (match.id === input.watcher.id) continue;
    await input.db.insert(notifications).values({
      userId: match.id,
      type: "round_invite",
      title: `${input.watcher.name} invited you to a debate round`,
      body: roundBody,
      link: DEBATE_LINK,
      createdAt: now,
    });
    notified.push(match.email);
  }

  const mailer = input.mailer ?? defaultMailer;
  for (const email of emails) {
    const sent = await mailer({
      to: email,
      inviterName: input.watcher.name,
      tournamentName: input.tournamentName,
      roundLevel: input.roundLevel,
      link: DEBATE_LINK,
    });
    (sent ? emailed : skippedEmail).push(email);
  }

  return { invited, notified, emailed, skippedEmail };
}
