import { Img, Link, Section, Text } from "@react-email/components";
import { EmailButton, EmailHeading, EmailLayout, EmailText, colors } from "../components/EmailLayout";
import { FeatureList } from "../components/FeatureList";
import { APP_NAME, siteUrl } from "../site";

export interface WelcomeEmailProps {
  baseUrl?: string;
}

/**
 * Promo shot of the video Alternatives tab (Aff win chance vs. rebuttal
 * redos). Same asset the homepage hero thumbnail uses.
 */
export const WELCOME_OUTCOMES_IMAGE = "https://i.imgur.com/mT2umOx.jpeg";

export const WELCOME_OUTCOMES_ALT =
  "Alternatives tab: Aff win chance for the speech as given versus three rebuttal redos";

export function welcomeSubject(_props: WelcomeEmailProps = {}): string {
  return `Welcome to ${APP_NAME}`;
}

/**
 * Sent once to a new account. The links match the first-sign-in welcome
 * dialog (packages/platform/debate-webview FirstLoginWelcomeDialog) so the email and
 * the app point new users at the same places.
 */
export function WelcomeEmail({ baseUrl }: WelcomeEmailProps) {
  const url = (path: string) => siteUrl(baseUrl, path);
  return (
    <EmailLayout
      preview={`Research, flow and practice in one place. Here's where to start.`}
      baseUrl={baseUrl}
    >
      <EmailHeading>Welcome!</EmailHeading>
      <EmailText>
        {APP_NAME} is one place for competitive debaters in Policy, LD and Public Forum to
        research evidence, cut cards, flow rounds and practice. Here's where most people start:
      </EmailText>
      <Section style={promoSection}>
        <Link href={url("/videos")} style={{ textDecoration: "none", color: colors.text }}>
          <Img
            src={WELCOME_OUTCOMES_IMAGE}
            width={496}
            alt={WELCOME_OUTCOMES_ALT}
            style={promoImage}
          />
          <Text style={promoCaption}>
            Alternative video outcomes and rebuttal redos — open a round, try other responses, and
            see how they swing the ballot.
          </Text>
        </Link>
      </Section>
      <FeatureList
        features={[
          {
            title: "Research evidence",
            description: "Search millions of cards and cut your own in the card editor.",
            href: url("/research"),
          },
          {
            title: "Practice debates",
            description: "Flow a round with the smart timer, or open a real one.",
            href: url("/debate"),
          },
          {
            title: "Debate vs AI",
            description: "Argue a full round against an AI opponent, in any format.",
            href: url("/practice/versus-ai"),
          },
          {
            title: "Watch videos",
            description: "NDT, Public Forum and LD rounds plus coaching lectures.",
            href: url("/videos"),
          },
          {
            title: "Explore the docs",
            description: "Guides for every tool, from cutting cards to flowing rounds.",
            href: url("/docs"),
          },
        ]}
      />
      <EmailButton href={url("/")}>Open {APP_NAME}</EmailButton>
    </EmailLayout>
  );
}

WelcomeEmail.PreviewProps = {} satisfies WelcomeEmailProps;

const promoSection = { margin: "8px 0 20px" };
const promoImage = {
  border: `1px solid ${colors.border}`,
  borderRadius: "10px",
  display: "block",
  height: "auto",
  maxWidth: "100%",
  width: "100%",
};
const promoCaption = {
  color: colors.muted,
  fontSize: "13px",
  lineHeight: "19px",
  margin: "10px 0 0",
};
