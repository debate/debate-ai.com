import { Fragment } from "react";
import { Link, Section, Text } from "@react-email/components";
import { EmailButton, EmailDivider, EmailHeading, EmailLayout, EmailText, colors } from "../components/EmailLayout";
import { FeatureList } from "../components/FeatureList";
import { APP_NAME, siteUrl } from "../site";
import { digestToolFeatures, type DigestEmailFormatSection, type DigestEmailItem } from "./DigestEmail";

export interface WelcomeDigestEmailProps {
  baseUrl?: string;
  /** Per-format tip rounds and top files. An empty list drops the highlights block. */
  formats?: DigestEmailFormatSection[];
  /**
   * @deprecated Prefer {@link WelcomeDigestEmailProps.formats}. Flat lists are
   * still accepted so older callers keep compiling during the monthly upgrade.
   */
  files?: DigestEmailItem[];
  /**
   * @deprecated Prefer {@link WelcomeDigestEmailProps.formats}.
   */
  rounds?: DigestEmailItem[];
  /** What the digest covers, e.g. "Nov 1 – Dec 1". */
  periodLabel?: string;
}

export function welcomeDigestSubject(_props: WelcomeDigestEmailProps = {}): string {
  return `Welcome to ${APP_NAME} — here's what's new`;
}

function HighlightItems({ items, baseUrl }: { items: DigestEmailItem[]; baseUrl?: string }) {
  return (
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
  );
}

function FormatHighlights({
  format,
  baseUrl,
}: {
  format: DigestEmailFormatSection;
  baseUrl?: string;
}) {
  const rounds = format.rounds ?? [];
  const files = format.files ?? [];
  return (
    <>
      <EmailHeading>{format.label}</EmailHeading>
      {rounds.length > 0 ? (
        <>
          <EmailText>
            <strong>Top rounds</strong>
          </EmailText>
          <HighlightItems items={rounds} baseUrl={baseUrl} />
        </>
      ) : null}
      {files.length > 0 ? (
        <>
          <EmailText>
            <strong>Top files</strong>
          </EmailText>
          <HighlightItems items={files} baseUrl={baseUrl} />
        </>
      ) : null}
    </>
  );
}

/**
 * Premade admin list-send: the Welcome email's starting tools, then tip rounds
 * and top files from the monthly digest window, grouped by format.
 */
export function WelcomeDigestEmail({
  baseUrl,
  formats,
  files = [],
  rounds = [],
  periodLabel,
}: WelcomeDigestEmailProps) {
  const url = (path: string) => siteUrl(baseUrl, path);
  const sections =
    formats && formats.length > 0
      ? formats.filter((format) => (format.rounds?.length ?? 0) > 0 || (format.files?.length ?? 0) > 0)
      : files.length > 0 || rounds.length > 0
        ? [{ id: "highlights", label: "Highlights", files, rounds }]
        : [];

  return (
    <EmailLayout
      preview={`Welcome to ${APP_NAME} — research, practice, and what's new this month.`}
      baseUrl={baseUrl}
    >
      <EmailHeading>Welcome!</EmailHeading>
      <EmailText>
        {APP_NAME} is one place for competitive debaters in Policy, LD and Public Forum to research evidence, cut cards,
        flow rounds and practice. Here's where most people start:
      </EmailText>
      <FeatureList features={digestToolFeatures(baseUrl)} />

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
        sections.map((format, index) => (
          <Fragment key={format.id || format.label}>
            {index > 0 ? <EmailDivider /> : null}
            <FormatHighlights format={format} baseUrl={baseUrl} />
          </Fragment>
        ))
      )}

      <EmailButton href={url("/")}>Open {APP_NAME}</EmailButton>
    </EmailLayout>
  );
}

WelcomeDigestEmail.PreviewProps = {
  periodLabel: "Nov 1 – Dec 1",
  formats: [
    {
      id: "policy",
      label: "Policy",
      files: [
        { title: "Aff — Tax Reform Advantage", href: "/vcx27/aff/tax-reform-advantage", detail: "Policy · 42 cards" },
        { title: "Neg — Spending Disadvantage", href: "/vcx27/neg/spending-da", detail: "Policy · 18 pages" },
      ],
      rounds: [
        { title: "2026 TOC Finals: Greenhill CL vs Northview CT", href: "/videos/rounds/toc-finals", detail: "Policy · Nov 28" },
        { title: "Harvard Round Robin: Emory GY vs Iowa EW", href: "/videos/rounds/harvard-rr", detail: "Policy · Nov 26" },
      ],
    },
  ],
} satisfies WelcomeDigestEmailProps;
