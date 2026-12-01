import { Fragment } from "react";
import { Link, Section, Text } from "@react-email/components";
import { EmailButton, EmailDivider, EmailHeading, EmailLayout, EmailText, colors } from "../components/EmailLayout";
import { APP_NAME, siteUrl } from "../site";

/** One linked entry in a digest section. */
export interface DigestEmailItem {
  title: string;
  /** A site path (`/videos/...`) or an absolute URL; paths follow `baseUrl`. */
  href: string;
  /** One line under the title: a format, a date, a count. */
  detail?: string;
}

export interface DigestEmailProps {
  /** The reader's display name. */
  name?: string;
  baseUrl?: string;
  /** Newest Topic Starter files. An empty list drops the section. */
  files?: DigestEmailItem[];
  /** Newest videos. An empty list drops the section. */
  videos?: DigestEmailItem[];
  /** Practice drills that can be started from those videos. An empty list drops the section. */
  drills?: DigestEmailItem[];
  /** What the digest covers, e.g. "Nov 17 – Dec 1". */
  periodLabel?: string;
}

export function digestSubject(props: DigestEmailProps = {}): string {
  return props.periodLabel ? `What's new on ${APP_NAME}: ${props.periodLabel}` : `What's new on ${APP_NAME}`;
}

function DigestSection({ heading, items, baseUrl }: { heading: string; items: DigestEmailItem[]; baseUrl?: string }) {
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
 * The biweekly digest: the newest files, videos and the practice drills those
 * videos open up, each linked to its page. A section with no items is left
 * out, so the sender only has to skip the email when all three are empty.
 */
export function DigestEmail({ name, baseUrl, files = [], videos = [], drills = [], periodLabel }: DigestEmailProps) {
  const firstName = name?.trim().split(/\s+/)[0];
  const sections = [
    { heading: "New files", items: files },
    { heading: "New videos", items: videos },
    { heading: "Practice drills from these videos", items: drills },
  ].filter((section) => section.items.length > 0);

  return (
    <EmailLayout
      preview="The newest files, videos and practice drills on Debate AI."
      baseUrl={baseUrl}
      footerNote="You get this digest every two weeks. Turn it off any time under Settings → Notifications → Digest."
    >
      <EmailHeading>{firstName ? `${firstName}, here's what's new` : "Here's what's new"}</EmailHeading>
      <EmailText>
        {periodLabel ? `What was added to ${APP_NAME} (${periodLabel}).` : `What was added to ${APP_NAME} recently.`}
      </EmailText>
      {sections.map((section, index) => (
        <Fragment key={section.heading}>
          {index > 0 ? <EmailDivider /> : null}
          <DigestSection heading={section.heading} items={section.items} baseUrl={baseUrl} />
        </Fragment>
      ))}
      <EmailButton href={siteUrl(baseUrl, "/videos")}>Browse the library</EmailButton>
    </EmailLayout>
  );
}

DigestEmail.PreviewProps = {
  name: "Morgan Patel",
  periodLabel: "Nov 17 – Dec 1",
  files: [
    { title: "Aff — Tax Reform Advantage", href: "/vcx27/aff/tax-reform-advantage", detail: "Policy · 42 cards" },
    { title: "Neg — Spending Disadvantage", href: "/vcx27/neg/spending-da", detail: "Policy · 18 pages" },
  ],
  videos: [
    { title: "2026 TOC Finals: Greenhill CL vs Northview CT", href: "/videos", detail: "Policy · Nov 28" },
    { title: "PF case construction: claims, warrants, impacts", href: "/videos", detail: "Lecture · Nov 24" },
  ],
  drills: [
    {
      title: "Redo the 2NR: 2026 TOC Finals: Greenhill CL vs Northview CT",
      href: "/practice/debates",
      detail: "GOAT High School Policy Finals · Rebuttal Playlists",
    },
  ],
} satisfies DigestEmailProps;
