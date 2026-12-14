import { EmailButton, EmailHeading, EmailLayout, EmailText } from "../components/EmailLayout";
import { APP_NAME, siteUrl } from "../site";

export interface TeammateInviteEmailProps {
  /** Who sent the invite. */
  inviterName: string;
  /** School or team name from signup onboarding. */
  schoolOrTeamName?: string | null;
  /** Dollar amount for referral copy ("earn $50 for referrals"). */
  referralRewardDisplay?: number;
  /** XP the inviter earns when this invitee signs up. */
  teammateSignupXp?: number;
  /** Cap on teammate-signup XP rewards for the inviter. */
  teammateSignupXpMax?: number;
  /** Sign-up / home path. Defaults to `/login`. */
  link?: string | null;
  baseUrl?: string;
}

export function teammateInviteSubject({ inviterName, schoolOrTeamName }: TeammateInviteEmailProps): string {
  const team = schoolOrTeamName?.trim();
  return team
    ? `${inviterName} invited you to join ${team} on ${APP_NAME}`
    : `${inviterName} invited you to join their team on ${APP_NAME}`;
}

/**
 * Sent when a new account invites school teammates during first-login
 * onboarding (POST /api/onboarding/teammate-invites).
 */
export function TeammateInviteEmail(props: TeammateInviteEmailProps) {
  const {
    inviterName,
    schoolOrTeamName,
    referralRewardDisplay = 50,
    teammateSignupXp = 100,
    teammateSignupXpMax = 10,
    link,
    baseUrl,
  } = props;
  const team = schoolOrTeamName?.trim();
  const href = siteUrl(baseUrl, link || "/login");
  return (
    <EmailLayout
      preview={`${inviterName} invited you to join ${team || "their debate team"} on ${APP_NAME}.`}
      baseUrl={baseUrl}
    >
      <EmailHeading>You&apos;re invited to a debate team</EmailHeading>
      <EmailText>
        {inviterName} invited you to join
        {team ? (
          <>
            {" "}
            <strong>{team}</strong>
          </>
        ) : (
          " their team"
        )}{" "}
        on {APP_NAME}.
      </EmailText>
      <EmailText>
        Create a free account to collaborate with teammates. Inviting friends earns $
        {referralRewardDisplay} for referrals, and teammates who sign up grant +{teammateSignupXp} XP (up to{" "}
        {teammateSignupXpMax}).
      </EmailText>
      <EmailButton href={href}>Join {APP_NAME}</EmailButton>
    </EmailLayout>
  );
}

TeammateInviteEmail.PreviewProps = {
  inviterName: "Alex Chen",
  schoolOrTeamName: "Lincoln High Debate",
  referralRewardDisplay: 50,
  teammateSignupXp: 100,
  teammateSignupXpMax: 10,
  link: "/login",
} satisfies TeammateInviteEmailProps;
