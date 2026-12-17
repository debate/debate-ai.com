import { Fragment } from "react";
import { Link, Section, Text } from "@react-email/components";
import { EmailButton, EmailDivider, EmailHeading, EmailLayout, EmailText, colors } from "../components/EmailLayout";
import { FeatureList } from "../components/FeatureList";
import { APP_NAME, siteUrl } from "../site";

/** One linked entry in a digest section. */
export interface DigestEmailItem {
  title: string;
  /** A site path (`/videos/...`) or an absolute URL; paths follow `baseUrl`. */
  href: string;
  /** One line under the title: a format, a date, a count. */
  detail?: string;
}

/** Tip rounds and top files for one debate format. */
export interface DigestEmailFormatSection {
  id: string;
  label: string;
  rounds?: DigestEmailItem[];
  files?: DigestEmailItem[];
}

export interface DigestEmailProps {
  baseUrl?: string;
  /** Per-format tip rounds and top files. Formats with nothing are omitted by the builder. */
  formats?: DigestEmailFormatSection[];
  /** What the digest covers, e.g. "Nov 1 – Dec 1". */
  periodLabel?: string;
}

export function digestSubject(props: DigestEmailProps = {}): string {
  return props.periodLabel ? `What's new on ${APP_NAME}: ${props.periodLabel}` : `What's new on ${APP_NAME}`;
}

function DigestItems({ items, baseUrl }: { items: DigestEmailItem[]; baseUrl?: string }) {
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

function FormatSection({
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
          <DigestItems items={rounds} baseUrl={baseUrl} />
        </>
      ) : null}
      {files.length > 0 ? (
        <>
          <EmailText>
            <strong>Top files</strong>
          </EmailText>
          <DigestItems items={files} baseUrl={baseUrl} />
        </>
      ) : null}
    </>
  );
}

/** Product links in the digest footer — rankings plus the other main tools. */
export function digestToolFeatures(baseUrl?: string) {
  const url = (path: string) => siteUrl(baseUrl, path);
  return [
    {
      title: "Rankings",
      description: "Team and school standings by format and season.",
      href: url("/rank"),
    },
    {
      title: "Research evidence",
      description: "Search millions of cards and cut your own in the card editor.",
      href: url("/research"),
    },
    {
      title: "Shared cites & files",
      description: "Browse shared cards and open your outlines workspace.",
      href: url("/research/cards"),
    },
    {
      title: "Watch videos",
      description: "Policy, College, Public Forum and LD rounds plus coaching lectures.",
      href: url("/videos"),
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
  ];
}

/**
 * The monthly digest: tip rounds (top 5) and top files (latest 2) per format,
 * then rankings and the other Debate AI tools. A format with no items is left
 * out, so the sender only has to skip the email when every format is empty.
 */
export function DigestEmail({ baseUrl, formats = [], periodLabel }: DigestEmailProps) {
  const sections = formats.filter(
    (format) => (format.rounds?.length ?? 0) > 0 || (format.files?.length ?? 0) > 0,
  );

  return (
    <EmailLayout
      preview="Tip rounds and top files recently added to Debate AI."
      baseUrl={baseUrl}
      footerNote="You get this digest every month. Turn it off any time under Settings → Notifications → Digest."
    >
      <EmailHeading>Here's what's new</EmailHeading>
      <EmailText>
        {periodLabel
          ? `Tip rounds and top files added to ${APP_NAME} (${periodLabel}).`
          : `Tip rounds and top files recently added to ${APP_NAME}.`}
      </EmailText>
      {sections.map((format, index) => (
        <Fragment key={format.id || format.label}>
          {index > 0 ? <EmailDivider /> : null}
          <FormatSection format={format} baseUrl={baseUrl} />
        </Fragment>
      ))}

      <EmailDivider />
      <EmailHeading>{`Tools on ${APP_NAME}`}</EmailHeading>
      <EmailText>Rankings and the other places most debaters start.</EmailText>
      <FeatureList features={digestToolFeatures(baseUrl)} />

      <EmailButton href={siteUrl(baseUrl, "/videos")}>Browse the library</EmailButton>
    </EmailLayout>
  );
}

DigestEmail.PreviewProps = {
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
    {
      id: "ld",
      label: "Lincoln-Douglas",
      files: [{ title: "Aff — Value Framework", href: "/lda27/aff/value-framework", detail: "LD · 12 cards" }],
      rounds: [{ title: "TOC LD Semis: Strake Jesuit vs Greenhill", href: "/videos/rounds/toc-ld-semis", detail: "LD · Nov 27" }],
    },
  ],
} satisfies DigestEmailProps;
