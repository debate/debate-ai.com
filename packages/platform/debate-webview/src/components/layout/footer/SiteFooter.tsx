"use client";

/**
 * @fileoverview The standard site footer: a multi-column marketing
 * footer for the pages that are marketing surfaces rather than app chrome.
 *
 * The sidebar already carries a link row of its own (`ToolSidebarFooter`, the
 * `Footer` in `debate-videos`), which is the right shape for a 300px column
 * under a nav tree. It is not the right shape for the bottom of a full-width
 * page: on the homepage there is no sidebar to hang it from, and the page ends
 * at the catalog with nothing after it. This is that footer: a brand block
 * (wordmark) beside three columns — Debate (Watch, Live Round, Practice,
 * Tournaments, Rankings), Research (from the shared tool section), then Learn —
 * rather than restating every sidebar row. There is no Apps column: the dock's five
 * destinations are the dock icons themselves, not a restated catalog. The
 * brand block also carries, under the wordmark, one row of icon buttons for
 * the site and community links (including a mailto mail icon for the support
 * inbox) and then the copyright with a row of labelled links (each with a
 * Lucide icon): Terms, Privacy, Status, Docs and Feedback. Status opens the
 * UptimeRobot public status page. Feedback opens the same
 * {@link FeedbackDialog} the settings sidebar footer uses (not a mailto).
 * The column fills the space beside the taller link columns. There is no
 * bottom bar.
 *
 * Its colors are theme tokens (`background`, `foreground`, `muted-foreground`,
 * `border`, `primary`, `accent`), the same ones the page and sidebar use, so it
 * follows the light, dark and custom (e.g. cream) themes.
 *
 * Column destinations are derived from the shared nav lists rather than
 * restated, so labels and hrefs cannot drift from the app: `FOOTER_LINKS` is
 * the same list the dock's Settings menu shows under Site Links;
 * Debate leads with Watch from `VIDEO_ROUNDS_LINK` (the sidebar Watch item)
 * and Live Round at `/debate` (the live FIAT round page), then the rest of
 * `VIDEOS_SECTION_DEBATE_LINKS` (minus the Live Debate row, which Live Round
 * restates). Research from `SIDEBAR_TOOL_SECTIONS`; Learn from
 * `LEARNING_LINKS` plus Learn to Debate. Adding a Research tool in
 * `debate-videos` still puts it here.
 *
 * In-app routes are followed in place through the router, so the sidebar and
 * the persistent player survive the hop; an outside site opens in a new tab.
 * `/docs` is the one in-app-looking URL that needs a real page load, because
 * the help site renders without the app shell (`hardNavigate`, same as in
 * `debate-videos`' footer).
 *
 * @module components/layout/footer/SiteFooter
 */

import { useState } from "react";
import Link from "next/link";
import {
  Activity,
  FileText,
  Library,
  LockKeyhole,
  Mail,
  MessageSquare,
  MessageSquareText,
  Rss,
  ScrollText,
} from "lucide-react";
import { SiFacebook, SiYoutube } from "@icons-pack/react-simple-icons";

import {
  FOOTER_LINKS,
  LEARNING_LINKS,
  LEARNING_SECTION_TITLE,
  SIDEBAR_TOOL_SECTIONS,
  VIDEO_ROUNDS_LINK,
  VIDEOS_SECTION_DEBATE_LINKS,
  VIDEOS_SECTION_TITLE,
  type FooterLink,
} from "@debate-ai/videos";

import { DebateAiLogo } from "@debate-ai/icons/brand";
import { APP_EMAIL, APP_LOGO_HEIGHT, APP_LOGO_WIDTH, APP_NAME } from "../../../lib/config/site";
import { STATUS_PAGE_URL } from "../../../lib/ui/features/status-badge";
import { FeedbackDialog } from "../../settings/FeedbackDialog";

interface FooterSectionLink {
  /** In-app path, or an absolute URL for an outside site. */
  href: string;
  label: string;
  icon?: FooterLink["icon"];
  /** Forces a full page load for an in-app-looking URL. See {@link FooterLink}. */
  hardNavigate?: boolean;
}

/** The site's own links, in the order `FOOTER_LINKS` lists them. */
const toLinks = (links: FooterLink[]): FooterSectionLink[] =>
  links.map((link) => ({
    href: link.url,
    label: link.text,
    icon: link.icon,
    hardNavigate: link.hardNavigate,
  }));

/** Debate AI's YouTube channel, shown beside the site links as an icon. */
const YOUTUBE_URL = "https://www.youtube.com/@agents_dev_vids";

/** The Debate Coaches Facebook group, shown beside the site links as an icon. */
const FACEBOOK_URL = "https://www.facebook.com/groups/DEBATECOACHES";

/** Terms and Privacy print as labelled links beside the copyright, not in the icon button row. */
const LEGAL_HREFS = new Set(["/legal/terms", "/legal/privacy"]);

/**
 * The brand block's icon row: `FOOTER_LINKS` in their own order (minus the two
 * legal pages and Docs, which have their own labelled links in the legal row),
 * then a mailto mail icon for the support inbox, YouTube and the Facebook
 * group. The mail icon, YouTube and Facebook are footer-only, so they are
 * added here rather than to `FOOTER_LINKS`, which the sidebar footer and the
 * dock menu share. Discord remains the "Support" community icon from
 * `FOOTER_LINKS`; the mail icon is labelled Email so the two stay distinct.
 */
const SITE_ICON_LINKS: FooterSectionLink[] = [
  ...toLinks(FOOTER_LINKS).filter(
    (link) => !LEGAL_HREFS.has(link.href) && link.label !== "Docs",
  ),
  { href: `mailto:${APP_EMAIL}`, label: "Email", icon: Mail },
  { href: YOUTUBE_URL, label: "YouTube", icon: SiYoutube },
  { href: FACEBOOK_URL, label: "Debate Coaches Facebook group", icon: SiFacebook },
];

/**
 * Learn, the footer's last column: the sidebar's pinned Learn rows (Forums
 * first, then Lectures; Homepage is printed here as "AI Journal" at
 * `/journal`), then Blog at `/blog`, then Learn to Debate. The column
 * heading still links to `/docs`; Introduction is not a row. Topics is not
 * restated here: the Research column already lists it from
 * `SIDEBAR_TOOL_SECTIONS` at `/topics`, and the old `/docs/topics/…` path is
 * gone. `/docs`, `/journal`, and `/blog` need a real page load, because that
 * site renders without the app shell.
 */
const JOURNAL_HREF = "/journal";
const BLOG_HREF = "/blog";

const LEARNING_FOOTER_LINKS: FooterSectionLink[] = [
  ...LEARNING_LINKS.map((link) => {
    const journal = link.href === "/practice/features" && link.title === "Homepage";
    const href = journal ? JOURNAL_HREF : link.href;
    return {
      href,
      label: journal ? "AI Journal" : link.title,
      icon: link.icon,
      hardNavigate: href === "/docs" || href === JOURNAL_HREF,
    };
  }),
  { href: BLOG_HREF, label: "Blog", icon: Rss, hardNavigate: true },
  { href: "/docs/debate-basics/debate-resource-links", label: "Learn to Debate", icon: Library },
];

/**
 * The labelled links printed after the copyright: Terms of Service and Privacy
 * Policy (same glyphs as `FOOTER_LINKS`), then Status (UptimeRobot public
 * status page), then the docs features index. Feedback is not in this list —
 * it is a button that opens {@link FeedbackDialog}, the same form as the
 * settings sidebar footer. The support inbox is a mail icon in
 * {@link SITE_ICON_LINKS}, not a labelled legal-row link. `/docs/features`
 * needs a real page load (no app shell).
 */
const LEGAL_LINKS: FooterSectionLink[] = [
  { href: "/legal/terms", label: "Terms", icon: ScrollText },
  { href: "/legal/privacy", label: "Privacy", icon: LockKeyhole },
  { href: STATUS_PAGE_URL, label: "Status", icon: Activity },
  { href: "/docs/features", label: "Docs", icon: FileText, hardNavigate: true },
];

/**
 * Debate column rows for the marketing footer. Watch is first, at the same
 * `/videos/rounds` destination as the sidebar Watch item (`VIDEO_ROUNDS_LINK`;
 * the rail labels that destination Watch). Live Round is `/debate`, the live
 * FIAT round page — the sidebar calls that row Live Debate. Practice,
 * Tournaments and Rankings follow from `VIDEOS_SECTION_DEBATE_LINKS`.
 */
const DEBATE_FOOTER_LINKS: FooterSectionLink[] = [
  {
    href: VIDEO_ROUNDS_LINK.href,
    label: "Watch",
    icon: VIDEO_ROUNDS_LINK.glyph,
  },
  { href: "/debate", label: "Live Round", icon: MessageSquare },
  ...VIDEOS_SECTION_DEBATE_LINKS.filter((tool) => tool.title !== "Live Debate").map(
    (tool) => ({
      href: tool.href,
      label: tool.title,
      icon: tool.icon,
    }),
  ),
];

/**
 * Resting type for the copyright line and the legal link row under it.
 * One small size, one muted color, one regular weight.
 */
const FINE_PRINT_CLASS = "text-xs font-normal text-muted-foreground";

/** Fine-print class shared by legal `<a>`s (via {@link FooterRow}) and the Feedback button. */
const LEGAL_LINK_CLASS = `inline-flex items-center gap-1.5 rounded-sm py-1 ${FINE_PRINT_CLASS} transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none`;

/**
 * The footer's three link columns: Debate (Watch, Live Round, Practice,
 * Tournaments, Rankings), then each remaining nav-tree section (Research),
 * then Learn, which heads its column with a link to `/docs`. Destinations
 * still come from the shared nav lists so labels and hrefs cannot drift
 * from the sidebar.
 */
const SECTIONS: { title: string; href?: string; links: FooterSectionLink[] }[] = [
  {
    title: VIDEOS_SECTION_TITLE,
    links: DEBATE_FOOTER_LINKS,
  },
  ...SIDEBAR_TOOL_SECTIONS.map((section) => ({
    title: section.title,
    links: section.tools.map((tool) => ({
      href: tool.href,
      label: tool.title,
      icon: tool.icon,
    })),
  })),
  { title: LEARNING_SECTION_TITLE, href: "/docs", links: LEARNING_FOOTER_LINKS },
];

/**
 * A single link, rendering as a router link, an in-place page load or a new tab.
 * With `iconOnly` it is a round themed icon button whose name lives
 * in `aria-label` and `title`. Otherwise the Lucide (or brand) icon sits
 * before the label, sized to the footer row.
 */
function FooterRow({
  href,
  label,
  icon: Icon,
  hardNavigate,
  iconOnly,
  finePrint,
}: FooterSectionLink & { iconOnly?: boolean; finePrint?: boolean }) {
  const isExternal = href.startsWith("http");
  const className = iconOnly
    ? "inline-flex size-9 items-center justify-center rounded-full bg-muted text-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none"
    : `inline-flex items-center gap-1.5 rounded-sm py-1 ${finePrint ? FINE_PRINT_CLASS : "text-sm text-muted-foreground"} transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none`;
  const a11y = iconOnly ? { "aria-label": label, title: label } : {};

  const contents = iconOnly ? (
    Icon ? <Icon aria-hidden="true" className="size-4 shrink-0" /> : null
  ) : (
    <>
      {Icon ? (
        <Icon
          aria-hidden="true"
          className={`${finePrint ? "size-3" : "size-3.5"} shrink-0`}
        />
      ) : null}
      {label}
    </>
  );

  if (isExternal || hardNavigate || href.startsWith("mailto:")) {
    return (
      <a
        href={href}
        target={isExternal ? "_blank" : "_self"}
        rel={isExternal ? "noopener noreferrer" : undefined}
        className={className}
        {...a11y}
      >
        {contents}
      </a>
    );
  }

  return (
    <Link href={href} prefetch={false} className={className} {...a11y}>
      {contents}
    </Link>
  );
}

/**
 * The standard footer for a full-width page.
 *
 * @returns The footer element: brand block (wordmark, icons, copyright, legal links) and link columns.
 */
export function SiteFooter() {
  const [feedbackOpen, setFeedbackOpen] = useState(false);

  return (
    <footer className="border-t border-border bg-background text-muted-foreground">
      <div className="mx-auto max-w-6xl pl-4 pr-8 py-8 sm:pl-6 sm:pr-12">
        <div className="flex flex-col gap-10 lg:flex-row lg:justify-between lg:gap-12">
          <div className="max-w-sm shrink-0">
            <a href="/" aria-label={`${APP_NAME} home`} className="inline-block">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={DebateAiLogo}
                alt={APP_NAME}
                width={APP_LOGO_WIDTH}
                height={APP_LOGO_HEIGHT}
                className="h-auto w-full max-w-[220px]"
              />
            </a>
            <nav aria-label="Site" className="mt-4">
              <ul className="flex flex-wrap gap-2">
                {SITE_ICON_LINKS.map((link) => (
                  <li key={`${link.href}:${link.label}`}>
                    <FooterRow {...link} iconOnly />
                  </li>
                ))}
              </ul>
            </nav>
            <div className="mt-4 flex flex-col gap-y-1">
              <p className={FINE_PRINT_CLASS}>© 2026 Debate AI Institute. All rights reserved.</p>
              <nav aria-label="Legal">
                <ul className="flex flex-wrap gap-x-4 gap-y-1">
                  {LEGAL_LINKS.map((link) => (
                    <li key={link.href}>
                      <FooterRow {...link} finePrint />
                    </li>
                  ))}
                  <li>
                    <button
                      type="button"
                      className={LEGAL_LINK_CLASS}
                      onClick={() => setFeedbackOpen(true)}
                    >
                      <MessageSquareText aria-hidden="true" className="size-3 shrink-0" />
                      Feedback
                    </button>
                  </li>
                </ul>
              </nav>
              <FeedbackDialog open={feedbackOpen} onOpenChange={setFeedbackOpen} />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-x-8 gap-y-8 sm:grid-cols-3 lg:grid-cols-none lg:grid-flow-col lg:gap-x-12">
            {SECTIONS.map((section) => (
              <div key={section.title} className="min-w-[9.5rem]">
                <nav aria-label={section.title}>
                  <h2 className="mb-4 text-xs font-bold uppercase tracking-wider text-foreground">
                    {section.href ? (
                      <a
                        href={section.href}
                        className="rounded-sm transition-colors hover:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none"
                      >
                        {section.title}
                      </a>
                    ) : (
                      section.title
                    )}
                  </h2>
                  <ul className="flex flex-col gap-0.5">
                    {section.links.map((link) => (
                      <li key={`${section.title}:${link.href}:${link.label}`}>
                        <FooterRow {...link} />
                      </li>
                    ))}
                  </ul>
                </nav>
              </div>
            ))}
          </div>
        </div>
      </div>
    </footer>
  );
}
