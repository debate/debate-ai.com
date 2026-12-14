import { NextRequest, NextResponse } from "next/server";
import { Resend } from "resend";
import { getDBFromContext } from "@/lib/database/context";
import { getSession } from "@/lib/auth/session";
import { getEnv } from "@/lib/env";
import { APP_EMAIL, APP_NAME } from "@debate-ai/webview/lib/config/site";
import { renderEmail } from "@/lib/emails/render";
import {
  TEAMMATE_INVITE_MAX,
  TEAMMATE_SIGNUP_XP,
  TEAMMATE_SIGNUP_XP_MAX,
  ONBOARDING_REFERRAL_REWARD_DISPLAY,
} from "@/lib/onboarding/constants";
import { createTeammateInvites } from "@/lib/onboarding/queries";

/**
 * Sends teammate invite emails from signup onboarding and records pending
 * rows for +100 XP when invitees sign up (capped at 10).
 *
 * POST `{ emails: string[], schoolOrTeamName?: string }` →
 * `{ created, alreadyInvited, emailed, notified, skipped, remainingSlots, rewards }`.
 */
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Sign in to invite teammates." }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const { emails, schoolOrTeamName } = (body ?? {}) as {
    emails?: unknown;
    schoolOrTeamName?: unknown;
  };

  if (!Array.isArray(emails)) {
    return NextResponse.json({ error: "Provide emails as an array of strings." }, { status: 400 });
  }

  const db = await getDBFromContext();
  const created = await createTeammateInvites(db, {
    inviterUserId: session.user.id,
    inviterEmail: session.user.email,
    schoolOrTeamName: typeof schoolOrTeamName === "string" ? schoolOrTeamName : "",
    emails: emails.filter((e): e is string => typeof e === "string"),
  });

  const emailed: string[] = [];
  const skipped = [...created.skipped];

  if (created.created.length > 0) {
    const resendKey = getEnv("RESEND_API_KEY") || getEnv("AUTH_RESEND_KEY");
    if (!resendKey) {
      console.log(
        `[dev] Teammate invites for ${created.created.join(", ")}: ${schoolOrTeamName || "team"}`,
      );
      skipped.push(...created.created);
    } else {
      const resend = new Resend(resendKey);
      const invite = await renderEmail("teammate-invite", {
        inviterName: session.user.name,
        schoolOrTeamName: typeof schoolOrTeamName === "string" ? schoolOrTeamName : "",
        referralRewardDisplay: ONBOARDING_REFERRAL_REWARD_DISPLAY,
        teammateSignupXp: TEAMMATE_SIGNUP_XP,
        teammateSignupXpMax: TEAMMATE_SIGNUP_XP_MAX,
        baseUrl: req.nextUrl.origin,
      }).catch((error) => {
        console.error("Failed to render the teammate invite email", error);
        return null;
      });
      const { applyUnsubscribeUrl, unsubscribeUrlFor } = await import("@/lib/emails/unsubscribe");
      const { canEmailKind } = await import("@/lib/emails/notification-settings");
      if (!invite) {
        skipped.push(...created.created);
      } else {
        const results = await Promise.allSettled(
          created.created.map(async (email) => {
            if (!(await canEmailKind(db, email, "teammate-invite"))) {
              throw new Error("unsubscribed");
            }
            const unsub = unsubscribeUrlFor(email, req.nextUrl.origin);
            const { error } = await resend.emails.send({
              from: `${APP_NAME} <${APP_EMAIL}>`,
              to: email,
              subject: invite.subject,
              html: applyUnsubscribeUrl(invite.html, unsub),
              text: applyUnsubscribeUrl(invite.text, unsub),
              headers: { "List-Unsubscribe": `<${unsub}>` },
            });
            if (error) throw error;
          }),
        );
        results.forEach((result, index) => {
          (result.status === "fulfilled" ? emailed : skipped).push(created.created[index]);
        });
      }
    }
  }

  return NextResponse.json({
    created: created.created,
    alreadyInvited: created.alreadyInvited,
    emailed,
    skipped,
    remainingSlots: created.remainingSlots,
    rewards: {
      referralDisplay: ONBOARDING_REFERRAL_REWARD_DISPLAY,
      teammateSignupXp: TEAMMATE_SIGNUP_XP,
      teammateSignupXpMax: TEAMMATE_SIGNUP_XP_MAX,
      inviteMax: TEAMMATE_INVITE_MAX,
    },
  });
}
