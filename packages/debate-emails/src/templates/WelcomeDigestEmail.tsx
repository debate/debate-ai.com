import { Fragment } from "react";
import { Link, Section, Text } from "@react-email/components";
import { EmailButton, EmailDivider, EmailHeading, EmailLayout, EmailText, colors } from "../components/EmailLayout";
import { FeatureList } from "../components/FeatureList";
import { APP_NAME, siteUrl } from "../site";
import type { DigestEmailItem } from "./DigestEmail";

export interface WelcomeDigestEmailProps {
  baseUrl?: string;
  /** Top Topic Starter files to highlight. An empty list drops the section. */
  files?: DigestEmailItem[];
  /** Tip / debate round videos to highlight. An empty list drops the section. */
  rounds?: DigestEmailItem[];
  /** What the digest covers, e.g. "Nov 24 – Dec 1". */
  periodLabel?: string;
}

export function welcomeDigestSubject(_props: WelcomeDigestEmailProps = {}): string {
  return `Welcome to ${APP_NAME} — here's what's new`;
}

function HighlightSection({
  heading,
  items,
  baseUrl,
}: {
  heading: string;
  items: DigestEmailItem[];
  baseUrl?: string;
}) {
  return (
    <>
      <EmailText>
        <strong>{heading}</strong>
      </EmailText>
      <Section style={{ margin: "8px 0 4px" }}>
        {items.map((item) => (
          <Section key={`${item.href}|${item.title}`} style={{ margin: "0 0 12px" }}>
            <Text style={{ fontSize: "15px", fontWeight: 600, lineHeight: "22px", margin: 0 }}>
              <Link href={siteUrl(baseUrl, item.href)} style={{ color: colors.accent, textDecoration: "none" }}>
                {item.title}
              </Link>
            </Text>
            {item.detail ? (
              <Text style={{ color: colors.muted, fontSize: "13px", lineHeight: "19px", margin: 0 }}>{item.detail}</Text>
            ) : null}
          </Section>
        ))}
      </Section>
    </>
  );
}

/**
 * Premade admin list-send: the Welcome email's starting tools, then tip rounds
 * and top files from the weekly digest window.
 */
export function WelcomeDigestEmail({
  baseUrl,
  files = [],
  rounds = [],
  periodLabel,
}: WelcomeDigestEmailProps) {
  const url = (path: string) => siteUrl(baseUrl, path);
  const sections = [
    { heading: "Top files", items: files },
    { heading: "Tip rounds", items: rounds },
  ].filter((section) => section.items.length > 0);

  return (
    <EmailLayout
      preview={`Welcome to ${APP_NAME} — research, practice, and what's new this week.`}
      baseUrl={baseUrl}
    >
      <EmailHeading>Welcome!</EmailHeading>
      <EmailText>
        {APP_NAME} is one place for competitive debaters in Policy, LD and Public Forum to research evidence, cut cards,
        flow rounds and practice. Here's where most people start:
      </EmailText>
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

      <EmailDivider />
      <EmailHeading>Here's what's new</EmailHeading>
      <EmailText>
        {periodLabel
          ? `Tip rounds and top files added to ${APP_NAME} (${periodLabel}).`
          : `Tip rounds and top files recently added to ${APP_NAME}.`}
      </EmailText>
      {sections.length === 0 ? (
        <EmailText>Browse the library for the latest rounds and files.</EmailText>
      ) : (
        sections.map((section, index) => (
          <Fragment key={section.heading}>
            {index > 0 ? <EmailDivider /> : null}
            <HighlightSection heading={section.heading} items={section.items} baseUrl={baseUrl} />
          </Fragment>
        ))
      )}

      <EmailButton href={url("/")}>Open {APP_NAME}</EmailButton>
    </EmailLayout>
  );
}

WelcomeDigestEmail.PreviewProps = {
  periodLabel: "Nov 24 – Dec 1",
  files: [
    { title: "Aff — Tax Reform Advantage", href: "/vcx27/aff/tax-reform-advantage", detail: "Policy · 42 cards" },
    { title: "Neg — Spending Disadvantage", href: "/vcx27/neg/spending-da", detail: "Policy · 18 pages" },
  ],
  rounds: [
    { title: "2026 TOC Finals: Greenhill CL vs Northview CT", href: "/videos/rounds/toc-finals", detail: "Policy · Nov 28" },
    { title: "Harvard Round Robin: Emory GY vs Iowa EW", href: "/videos/rounds/harvard-rr", detail: "Policy · Nov 26" },
  ],
} satisfies WelcomeDigestEmailProps;
