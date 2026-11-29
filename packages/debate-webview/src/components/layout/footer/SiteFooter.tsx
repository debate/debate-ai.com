"use client";

/**
 * @fileoverview The standard site footer: brand block plus two columns of
 * links, for the pages that are marketing surfaces rather than app chrome.
 *
 * The sidebar already carries a link row of its own (`ToolSidebarFooter`, the
 * `Footer` in `debate-videos`), which is the right shape for a 300px column
 * under a nav tree. It is not the right shape for the bottom of a full-width
 * page: on the homepage there is no sidebar to hang it from, and the page ends
 * at the catalog with nothing after it. This is that footer — the sidebar's
 * apps and tool sections, each a column holding every item the sidebar lists
 * under it, followed by the site links.
 *
 * Every section is derived from the link data the rest of the chrome already
 * renders rather than restated, so the footer cannot drift from the app:
 * `FOOTER_LINKS` is the same one list the app dock's Settings menu shows under
 * Site Links, and
 * `APP_DOCK_LINKS`/`SIDEBAR_TOOL_SECTIONS` are the dock's icons and the nav
 * tree's sections and tools. Adding a link in `debate-videos` puts it in the sidebar
 * footer, the dock menu and here at once.
 *
 * In-app routes are followed in place through the router, so the sidebar and
 * the persistent player survive the hop; an outside site opens in a new tab.
 * `/docs` is the one in-app-looking URL that needs a real page load, because
 * the help site renders without the app shell (`hardNavigate`, same as in
 * `debate-videos`' footer).
 *
 * @module components/layout/footer/SiteFooter
 */

import Link from "next/link";
import { BookOpen, FileText } from "lucide-react";
import { SiYoutube } from "@icons-pack/react-simple-icons";

import {
  APP_DOCK_LINKS,
  FOOTER_LINKS,
  LEARNING_LINKS,
  SIDEBAR_TOOL_SECTIONS,
  type FooterLink,
} from "@debate-ai/videos";

import { DebateAiLogo } from "@debate-ai/icons/brand";
import { APP_NAME } from "../../../lib/config/site";

interface FooterSectionLink {
  /** In-app path, or an absolute URL for an outside site. */
  href: string;
  label: string;
  icon?: FooterLink["icon"];
  /** Forces a full page load for an in-app-looking URL. See {@link FooterLink}. */
  hardNavigate?: boolean;
}

/**
 * The dock's destinations, in the order the sidebar's apps group lists them,
 * plus Lectures, which has no other entry point in the chrome.
 */
const APPS_LINKS: FooterSectionLink[] = [
  ...APP_DOCK_LINKS.map((link) => ({
    href: link.href,
    label: link.title,
    icon: link.icon,
  })),
  { href: "/lectures", label: "Lectures", icon: BookOpen },
];

/** The site's own links, in the order `FOOTER_LINKS` lists them. */
const toLinks = (links: FooterLink[]): FooterSectionLink[] =>
  links.map((link) => ({
    href: link.url,
    label: link.text,
    icon: link.icon,
    hardNavigate: link.hardNavigate,
  }));

/** Debate AI's YouTube channel, shown beside the site links as an icon. */
const YOUTUBE_URL = "https://www.youtube.com/@debate-ai";

/**
 * The Site column's icon row: `FOOTER_LINKS` in their own order, Docs drawn as
 * a document, then YouTube. YouTube is footer-only, so it is added here rather
 * than to `FOOTER_LINKS`, which the sidebar footer and the dock menu share.
 */
const SITE_ICON_LINKS: FooterSectionLink[] = [
  ...toLinks(FOOTER_LINKS).map((link) =>
    link.label === "Docs" ? { ...link, icon: FileText } : link,
  ),
  { href: YOUTUBE_URL, label: "YouTube", icon: SiYoutube },
];

/**
 * Rules & Glossary (`/practice/rules`) and Overview Home (`/practice/features`)
 * stay in the sidebar, the docs tree, and the dock's Learning menu. The footer
 * is the one surface that does not list them.
 */
const FOOTER_EXCLUDED_LEARNING_HREFS = new Set(["/practice/rules", "/practice/features"]);

const FOOTER_LEARNING_LINKS: FooterSectionLink[] = LEARNING_LINKS.filter(
  (link) => !FOOTER_EXCLUDED_LEARNING_HREFS.has(link.href),
).map((link) => ({
  href: link.href,
  label: link.title,
  icon: link.icon,
}));

/**
 * The footer's columns, laid out the way the sidebar is: the apps, then each
 * of the nav tree's sections with every tool it holds (same titles, icons and
 * order as `NavMain`), then the site links. Learning is included only when it
 * still has a row after the two exclusions above, so an empty column is not printed.
 */
const SECTIONS: {
  title: string;
  links: FooterSectionLink[];
  /** Renders the links as a row of icon buttons instead of a text list. */
  iconOnly?: boolean;
}[] = [
  { title: "Apps", links: APPS_LINKS },
  ...SIDEBAR_TOOL_SECTIONS.map((section) => ({
    title: section.title,
    links: section.tools.map((tool) => ({
      href: tool.href,
      label: tool.title,
      icon: tool.icon,
    })),
  })),
  ...(FOOTER_LEARNING_LINKS.length > 0
    ? [{ title: "Learning", links: FOOTER_LEARNING_LINKS }]
    : []),
  { title: "Site", links: SITE_ICON_LINKS, iconOnly: true },
];

/**
 * A single row, rendering as a router link, an in-place page load or a new tab.
 * With `iconOnly` it is a round white-on-dark-blue icon button whose name lives
 * in `aria-label` and `title`.
 */
function FooterRow({
  href,
  label,
  icon: Icon,
  hardNavigate,
  iconOnly,
}: FooterSectionLink & { iconOnly?: boolean }) {
  const isExternal = href.startsWith("http");
  const className = iconOnly
    ? "inline-flex size-9 items-center justify-center rounded-full bg-blue-900 text-white transition-colors hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 motion-reduce:transition-none"
    : "group flex items-start gap-2 rounded-md py-1 text-sm text-muted-foreground transition-colors hover:text-foreground motion-reduce:transition-none";
  const a11y = iconOnly ? { "aria-label": label, title: label } : {};

  const contents = iconOnly ? (
    Icon ? <Icon aria-hidden="true" className="size-4 shrink-0" /> : null
  ) : (
    <>
      {Icon ? <Icon className="mt-0.5 size-4 shrink-0 opacity-70 transition-opacity group-hover:opacity-100" /> : null}
      <span>{label}</span>
    </>
  );

  if (isExternal || hardNavigate) {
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
 * @returns The footer element, brand block and link sections.
 */
export function SiteFooter() {
  return (
    <footer className="border-t border-border bg-background text-muted-foreground">
      <div className="mx-auto max-w-6xl px-4 py-12">
        <div className="mb-10">
          {/* The mark, not the wordmark alone: it is the one place the footer
              repeats the app's own identity, and `DebateAiLogo` is what the hero
              above it opens with. */}
          {/* <img src={DebateAiLogo} alt={APP_NAME} className="mb-4 h-8 w-auto" /> */}
          {/* <p className="max-w-xs text-sm leading-relaxed">
            Cut, flow, drill, debate — the whole round, from first card to final
            ballot.
          </p> */}
        </div>

        {/* On wide screens the columns are spread edge to edge with equal gaps
            between them, however many sections there are; a fixed grid left
            empty tracks on the right and bunched the links to the left. */}
        <div className="grid grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-3 lg:flex lg:justify-between lg:gap-x-8">
          {SECTIONS.map((section) => (
            <nav key={section.title} aria-label={section.title}>
              <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-foreground">
                {section.title}
              </h2>
              <ul className={section.iconOnly ? "flex flex-wrap gap-2" : "flex flex-col"}>
                {section.links.map((link) => (
                  <li key={`${section.title}:${link.href}:${link.label}`}>
                    <FooterRow {...link} iconOnly={section.iconOnly} />
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>

        <p className="mt-10 border-t border-border pt-6 text-center text-sm">
          © 2026 Debate AI Institute. All rights reserved.
        </p>
      </div>
    </footer>
  );
}