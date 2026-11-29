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
 * (wordmark, slogan, one row of icon buttons for the site and community
 * links, and the call to action) beside the sidebar's apps and tool sections,
 * each a column holding every item the sidebar lists under it, plus a Learning
 * column (the docs entry points). Below a divider, the copyright is followed by
 * Terms, Privacy and a Help and Support group (Docs, Email).
 *
 * Its colors are theme tokens (`background`, `foreground`, `muted-foreground`,
 * `border`, `primary`, `accent`), the same ones the page and sidebar use, so it
 * follows the light, dark and custom (e.g. cream) themes.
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
import { ArrowRight, BookOpen, FileText } from "lucide-react";
import { SiYoutube } from "@icons-pack/react-simple-icons";

import {
  APP_DOCK_LINKS,
  FOOTER_LINKS,
  LEARNING_LINKS,
  SIDEBAR_TOOL_SECTIONS,
  type FooterLink,
} from "@debate-ai/videos";

import { DebateAiLogo } from "@debate-ai/icons/brand";
import { APP_LOGO_HEIGHT, APP_LOGO_WIDTH, APP_NAME } from "../../../lib/config/site";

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
 * The Learning column: the sidebar's Learning rows (`LEARNING_LINKS`:
 * Introduction, Overview Home, Rules & Glossary) followed by the two docs
 * sections the docs tree opens with. The help site renders without the app
 * shell, so every `/docs` row is a real page load. Debate Basics has no landing
 * page of its own, so it opens the section's first page, "The Case for Debate".
 */
const FOOTER_LEARNING_LINKS: FooterSectionLink[] = [
  ...LEARNING_LINKS.map((link) => ({
    href: link.href,
    label: link.title,
    icon: link.icon,
    hardNavigate: link.href.startsWith("/docs"),
  })),
  { href: "/docs/debate-basics/start-debate-squad", label: "Debate Basics", hardNavigate: true },
  { href: "/docs/features", label: "Features", hardNavigate: true },
];

/** Terms of Service and Privacy Policy are separate pages; they sit in the bottom bar after the copyright. */
const LEGAL_LINKS: FooterSectionLink[] = [
  { href: "/legal/terms", label: "Terms" },
  { href: "/legal/privacy", label: "Privacy" },
];

/** Where support questions go; the bottom bar's Help and Support group ends with it. */
const SUPPORT_EMAIL = "support@debate-ai.com";

/** Help and Support: the docs, then email. Follows Terms and Privacy in the bottom bar. */
const HELP_LINKS: FooterSectionLink[] = [
  { href: "/docs", label: "Docs", hardNavigate: true },
  { href: `mailto:${SUPPORT_EMAIL}`, label: "Email" },
];

/** The call to action under the slogan: a full round against an AI opponent. */
const CTA = { href: "/practice/versus-ai", label: "Start a debate vs AI" };

/**
 * The footer's link columns, laid out the way the sidebar is: the apps, then
 * each of the nav tree's sections with every tool it holds (same titles and
 * order as `NavMain`), then Learning.
 */
const SECTIONS: { title: string; links: FooterSectionLink[] }[] = [
  { title: "Apps", links: APPS_LINKS },
  ...SIDEBAR_TOOL_SECTIONS.map((section) => ({
    title: section.title,
    links: section.tools.map((tool) => ({
      href: tool.href,
      label: tool.title,
    })),
  })),
  { title: "Learning", links: FOOTER_LEARNING_LINKS },
];

/**
 * A single link, rendering as a router link, an in-place page load or a new tab.
 * With `iconOnly` it is a round themed icon button whose name lives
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
  const isMailto = href.startsWith("mailto:");
  const className = iconOnly
    ? "inline-flex size-9 items-center justify-center rounded-full bg-muted text-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none"
    : "inline-block rounded-sm py-1 text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none";
  const a11y = iconOnly ? { "aria-label": label, title: label } : {};

  const contents = iconOnly ? (
    Icon ? <Icon aria-hidden="true" className="size-4 shrink-0" /> : null
  ) : (
    label
  );

  if (isExternal || isMailto || hardNavigate) {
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
 * @returns The footer element: brand block, link columns, and the bottom bar.
 */
export function SiteFooter() {
  return (
    <footer className="border-t border-border bg-background text-muted-foreground">
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <div className="flex flex-col gap-12 lg:flex-row lg:justify-between lg:gap-16">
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
            <p className="mt-5 text-sm leading-relaxed text-muted-foreground">
              If AI is humanity&apos;s last invention, then the debate on collective
              consciousness is the final frontier.
            </p>
            <div className="mt-5">
              <nav aria-label="Site">
                <ul className="flex flex-wrap gap-2">
                  {SITE_ICON_LINKS.map((link) => (
                    <li key={`${link.href}:${link.label}`}>
                      <FooterRow {...link} iconOnly />
                    </li>
                  ))}
                </ul>
              </nav>
            </div>
            <Link
              href={CTA.href}
              prefetch={false}
              className="mt-6 inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none"
            >
              {CTA.label}
              <ArrowRight aria-hidden="true" className="size-4" />
            </Link>
          </div>

          <div className="grid grid-cols-2 gap-x-8 gap-y-10 sm:grid-cols-3 lg:grid-cols-none lg:grid-flow-col lg:gap-x-12">
            {SECTIONS.map((section) => (
              <nav key={section.title} aria-label={section.title}>
                <h2 className="mb-3 text-xs font-bold uppercase tracking-wider text-foreground">
                  {section.title}
                </h2>
                <ul className="flex flex-col">
                  {section.links.map((link) => (
                    <li key={`${section.title}:${link.href}:${link.label}`}>
                      <FooterRow {...link} />
                    </li>
                  ))}
                </ul>
              </nav>
            ))}
          </div>
        </div>

        <div className="mt-12 flex flex-col gap-x-6 gap-y-1 border-t border-border pt-6 sm:flex-row sm:flex-wrap sm:items-center">
          <p className="text-xs text-muted-foreground">
            © 2026 Debate AI Institute. All rights reserved.
          </p>
          <nav aria-label="Legal">
            <ul className="flex flex-wrap gap-x-4">
              {LEGAL_LINKS.map((link) => (
                <li key={link.href}>
                  <FooterRow {...link} />
                </li>
              ))}
            </ul>
          </nav>
          <nav aria-label="Help and Support" className="flex flex-wrap items-center gap-x-4">
            <span className="text-sm font-medium text-foreground">Help and Support</span>
            <ul className="flex flex-wrap gap-x-4">
              {HELP_LINKS.map((link) => (
                <li key={link.href}>
                  <FooterRow {...link} />
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </div>
    </footer>
  );
}
