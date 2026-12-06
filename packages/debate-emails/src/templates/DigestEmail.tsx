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
  /**
   * Newest lecture / non-round videos. An empty list drops the section.
   * Round recordings go in {@link DigestEmailProps.rounds}.
   */
  videos?: DigestEmailItem[];
  /** Newest debate round videos. An empty list drops the section. */
  rounds?: DigestEmailItem[];
  /** Practice drills that can be started from those videos. An empty list drops the section. */
  drills?: DigestEmailItem[];
  /** What the digest covers, e.g. "Nov 24 – Dec 1". */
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
 * The weekly digest: newest files, lecture videos, round videos, and the
 * practice drills those videos open up — each linked to its page — plus a
 * prompt to add more digest emails under Settings → Notifications. A section
 * with no items is left out (except Add more emails, which always shows), so
 * the sender only has to skip the email when every content section is empty.
 */
export function DigestEmail({
  name,
  baseUrl,
  files = [],
  videos = [],
  rounds = [],
  drills = [],
  periodLabel,
}: DigestEmailProps) {
  const firstName = name?.trim().split(/\s+/)[0];
  const sections = [
    { heading: "New files", items: files },
    { heading: "New videos", items: videos },
    { heading: "New rounds", items: rounds },
    { heading: "Practice drills from these videos", items: drills },
  ].filter((section) => section.items.length > 0);
  const notificationsHref = siteUrl(baseUrl, "/settings?category=notifications");

  return (
    <EmailLayout
      preview="The newest videos and rounds on Debate AI, plus how to add more digest emails."
      baseUrl={baseUrl}
      footerNote="You get this digest every week. Turn it off any time under Settings → Notifications → Digest."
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
      <EmailDivider />
      <EmailText>
        <strong>Add more emails</strong>
      </EmailText>
      <EmailText>
        Want a coach or teammate on this digest too? Ask them to turn on Digest under Settings → Notifications, or open
        your notification settings to manage Debate AI email.
      </EmailText>
      <EmailButton href={notificationsHref}>Manage digest emails</EmailButton>
    </EmailLayout>
  );
}

DigestEmail.PreviewProps = {
  name: "Morgan Patel",
  periodLabel: "Nov 24 – Dec 1",
  files: [
    { title: "Aff — Tax Reform Advantage", href: "/vcx27/aff/tax-reform-advantage", detail: "Policy · 42 cards" },
    { title: "Neg — Spending Disadvantage", href: "/vcx27/neg/spending-da", detail: "Policy · 18 pages" },
  ],
  videos: [
    { title: "PF case construction: claims, warrants, impacts", href: "/videos/lectures/pf-case", detail: "Lecture · Nov 24" },
    { title: "How to flow cross-ex without missing warrants", href: "/videos/lectures/flow-cx", detail: "Lecture · Nov 25" },
  ],
  rounds: [
    { title: "2026 TOC Finals: Greenhill CL vs Northview CT", href: "/videos/rounds/toc-finals", detail: "Policy · Nov 28" },
    { title: "Harvard Round Robin: Emory GY vs Iowa EW", href: "/videos/rounds/harvard-rr", detail: "Policy · Nov 26" },
  ],
  drills: [
    {
      title: "Redo the 2NR: 2026 TOC Finals: Greenhill CL vs Northview CT",
      href: "/practice/debates",
      detail: "GOAT High School Policy Finals · Rebuttal Playlists",
    },
  ],
} satisfies DigestEmailProps;
