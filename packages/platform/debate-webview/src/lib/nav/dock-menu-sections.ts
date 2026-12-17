/**
 * @fileoverview The nav sections the app dock's Settings menu shows, derived
 * from the same data the desktop sidebar renders.
 *
 * The sidebar (`AppSidebarShell`'s `<aside>`, and `/videos`'s own) is `md+`
 * only, so on a phone the dock's Settings menu is the whole navigation. It
 * used to carry the `/tools` catalog and the footer links but not the
 * sidebar's Debates section or its glossary/rankings pair, which left those
 * destinations reachable on a desktop and nowhere on a phone. Building the
 * menu out of `debate-videos`' sidebar data instead of a hand-kept copy is
 * what keeps that from happening again — a link added to the tree is in the
 * mobile menu the same day.
 *
 * There is no "Apps" section any more. It was the menu's one catalog — the
 * dock's own destinations as plain rows, then every surface in
 * `feature-catalog.ts` as a nested submenu per category — which made the
 * Settings menu a second, deeper copy of `/practice/features`. The catalog is reached
 * from the command palette's "All Features" entry instead, and the dock's
 * four destinations are the dock's four icons, sitting directly beside the
 * menu that listed them.
 *
 * Plain data in `lib/` rather than JSX in the component so
 * `__tests__/dock-menu-sections.test.ts` can assert the coverage directly.
 *
 * @module lib/nav/dock-menu-sections
 */

import { BookOpen, Clapperboard, type LucideIcon } from "lucide-react"
// Deep imports rather than the package root: these three modules are plain
// data (no React, no image assets), which is what lets the Vitest project for
// `lib/` load them in a Node environment.
import { VIDEOS_SECTION_TITLE } from "@debate-ai/videos/src/components/navigation/sidebar-nav/sidebar-active-section"
import {
  ALL_LEARNING_LINKS,
  LEARNING_SECTION_TITLE,
  SIDEBAR_TOOL_SECTIONS,
  VIDEOS_SECTION_DEBATE_LINKS,
} from "@debate-ai/videos/src/components/navigation/sidebar-nav/sidebar-tool-sections"
import {
  SIDEBAR_VIDEO_LINKS,
} from "@debate-ai/videos/src/components/navigation/sidebar-nav/sidebar-video-links"
import {
  FOOTER_LINKS,
  type FooterLink,
} from "@debate-ai/videos/src/ui/layout/footer-links"

export interface DockMenuLink {
  href: string
  title: string
  /** The row's sidebar icon. Every link carries one, Debates included. */
  icon: LucideIcon
  /** Full page load for docs destinations that sit outside the app shell. */
  hardNavigate?: boolean
}

export interface DockMenuSection {
  /** Stable id, used as the submenu's React key. */
  id: string
  /** Submenu label — the sidebar heading this section mirrors. */
  title: string
  icon: LucideIcon
  links: DockMenuLink[]
}

/**
 * One submenu per sidebar section, in tree order: Debates (library rows plus
 * the former Debates tools), then the tool sections, then Learning.
 * Learning's docs pages are loaded at runtime, so this submenu carries only
 * the pinned links (News, Lectures, Homepage) and the
 * two reference pages, Formats & Rules and Glossary, which the docs tree
 * lists under Argument Overviews.
 */
export const SIDEBAR_MENU_SECTIONS: DockMenuSection[] = [
  {
    id: "videos",
    title: VIDEOS_SECTION_TITLE,
    icon: Clapperboard,
    links: [
      ...SIDEBAR_VIDEO_LINKS.map(({ href, title, glyph }) => ({
        href,
        title,
        icon: glyph,
      })),
      ...VIDEOS_SECTION_DEBATE_LINKS.map(({ href, title, icon }) => ({
        href,
        title,
        icon,
      })),
    ],
  },
  ...SIDEBAR_TOOL_SECTIONS.map((section) => ({
    id: section.id,
    title: section.title,
    icon: section.icon,
    links: section.tools.map(({ href, title, icon }) => ({ href, title, icon })),
  })),
  {
    id: "learning",
    title: LEARNING_SECTION_TITLE,
    icon: BookOpen,
    links: ALL_LEARNING_LINKS.map(({ href, title, icon, reloadDocument }) => ({
      href,
      title,
      icon,
      hardNavigate: reloadDocument,
    })),
  },
]

/** The footer's own links, all in the menu's one Site Links submenu. */
export const SITE_LINKS: FooterLink[] = FOOTER_LINKS

/** Every destination the Settings menu's sidebar submenus reach. */
export const DOCK_MENU_HREFS: ReadonlySet<string> = new Set<string>([
  ...SIDEBAR_MENU_SECTIONS.flatMap((section) => section.links.map((link) => link.href)),
  ...SITE_LINKS.map((link) => link.url),
])
