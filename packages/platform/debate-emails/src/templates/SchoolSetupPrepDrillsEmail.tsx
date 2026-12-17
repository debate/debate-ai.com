import { Link } from "@react-email/components";
import {
  EmailButton,
  EmailDivider,
  EmailHeading,
  EmailLayout,
  EmailText,
  colors,
} from "../components/EmailLayout";
import { FeatureList } from "../components/FeatureList";
import { APP_NAME, siteUrl } from "../site";

export interface SchoolSetupPrepDrillsEmailProps {
  /** Coach or school admin display name. */
  name?: string;
  /** Optional school name for the greeting. */
  schoolName?: string;
  baseUrl?: string;
}

export function schoolSetupPrepDrillsSubject(_props: SchoolSetupPrepDrillsEmailProps = {}): string {
  return `Set up your school on ${APP_NAME} and start prep drills`;
}

/**
 * Customer / school onboarding: claim a school page, then run Practice
 * Drills from a flowed round. Steps match Settings → My school
 * (packages/platform/debate-help-docs features/team-collaboration#school-pages) and
 * Practice Debates → Practice Drills
 * (features/tournaments-debaters#drill-sets); update both together.
 */
export function SchoolSetupPrepDrillsEmail({ name, schoolName, baseUrl }: SchoolSetupPrepDrillsEmailProps) {
  const url = (path: string) => siteUrl(baseUrl, path);
  const firstName = name?.trim().split(/\s+/)[0];
  const school = schoolName?.trim();
  return (
    <EmailLayout
      preview="Claim your school page, invite your squad, then turn a flowed round into practice drills."
      baseUrl={baseUrl}
    >
      <EmailHeading>
        {firstName
          ? `${firstName}, set up your school and start drilling`
          : "Set up your school and start drilling"}
      </EmailHeading>
      <EmailText>
        {APP_NAME} gives coaches and school admins one place to claim a school page, manage the
        roster, and turn flowed rounds into prep drills for the squad
        {school ? (
          <>
            {" "}
            at <strong>{school}</strong>
          </>
        ) : null}
        .
      </EmailText>

      <EmailText>
        <strong>1. Set up your school account</strong>
      </EmailText>
      <FeatureList
        features={[
          {
            title: "Create or sign in",
            description: `Use a free coach or school-admin account on ${APP_NAME}.`,
            href: url("/login"),
          },
          {
            title: "Claim your school page",
            description:
              "Open Settings → Debate Account → My school, pick your school (or create it), and choose Coach or School administrator.",
            href: url("/settings?category=my-school"),
          },
          {
            title: "Verify and get approved",
            description:
              "Confirm with a code to your school email (not a personal inbox), or explain your connection. A moderator approves the claim.",
            href: url("/docs/features/team-collaboration#school-pages"),
          },
          {
            title: "Manage teams and students",
            description:
              "Once approved, update teams, students, and the school logo on your school's page.",
            href: url("/settings?category=my-school"),
          },
        ]}
      />

      <EmailDivider />
      <EmailText>
        <strong>2. Get started with prep drills</strong>
      </EmailText>
      <EmailText>
        Practice Drills build overview, frontline, cross-ex, and collapse work from a round&apos;s
        flow — one set per round, with optional AI scripts and a Mark practiced toggle.
      </EmailText>
      <FeatureList
        features={[
          {
            title: "Flow a round",
            description: "Open a live or saved round in Debate and flow it (or reuse one you already have).",
            href: url("/debate"),
          },
          {
            title: "Open Practice Drills",
            description: "Go to Practice Debates → Practice Drills. Sets sync to each debater's account.",
            href: url("/practice/debates?section=drills"),
          },
          {
            title: "Generate and practice",
            description:
              "Generate drills from the current round, run them, mark them practiced, and set review reminders.",
            href: url("/docs/features/tournaments-debaters#drill-sets"),
          },
        ]}
      />

      <EmailButton href={url("/settings?category=my-school")}>Claim your school</EmailButton>
      <EmailText>
        Prefer drills first?{" "}
        <Link href={url("/practice/debates?section=drills")} style={{ color: colors.accent, textDecoration: "none" }}>
          Open Practice Drills
        </Link>
        .
      </EmailText>
    </EmailLayout>
  );
}

SchoolSetupPrepDrillsEmail.PreviewProps = {
  name: "Jordan Lee",
  schoolName: "Lincoln High Debate",
} satisfies SchoolSetupPrepDrillsEmailProps;
