/**
 * @fileoverview Nav data for the homepage Spaceship-style mega-menu topbar.
 *
 * Destinations mirror the footer columns and main sidebar sections (Research /
 * Learn / Debate) plus the dock Apps row as an optional secondary column.
 * Short descriptions are layered here so mega-menu rows can show title +
 * blurb without importing the whole sidebar tree UI.
 *
 * @module components/layout/homepage-header/homepage-nav
 */

import {
  BookOpen,
  Bot,
  Clapperboard,
  Compass,
  FileText,
  FolderOpen,
  GraduationCap,
  Library,
  Medal,
  MessageSquare,
  Newspaper,
  Presentation,
  Rss,
  Scale,
  Search,
  Share2,
  Sparkles,
  Trophy,
  type LucideIcon,
} from "lucide-react"
import { SiDiscord, SiGithub } from "@icons-pack/react-simple-icons"

import { README_SHOWCASE } from "../../../lib/ui/features/readme-media"

/** One destination row: icon, title, short description, href. */
export interface HomepageNavLink {
  href: string
  title: string
  description: string
  icon: LucideIcon | typeof SiGithub | typeof SiDiscord
  /** Full page load for docs / journal / blog routes outside the app shell. */
  hardNavigate?: boolean
}

/** Category whose panel fills the mega menu for a topbar trigger. */
export interface HomepageMegaCategory {
  id: string
  label: string
  /** One-line panel intro under the category title. */
  description: string
  icon: LucideIcon
  links: readonly HomepageNavLink[]
}

/** Top-level bar item (Research / Learn / Debate mega, About). */
export interface HomepageBarItem {
  id: string
  label: string
  /**
   * - `mega` — opens that category's mega panel (title + description links)
   * - `simple` — compact About dropdown
   */
  variant: "mega" | "simple"
  /** For `mega`: which {@link HOMEPAGE_MEGA_CATEGORIES} panel to show. */
  categoryId?: string
  links?: readonly HomepageNavLink[]
}

/** Debate: Watch Debates + Live Debate + footer Debate rows (Practice / Tournaments / Rankings). */
const DEBATE_LINKS: readonly HomepageNavLink[] = [
  {
    href: "/videos/rounds",
    title: "Watch Debates",
    description: "Round videos across formats, searchable and filterable.",
    icon: Clapperboard,
  },
  {
    href: "/debate",
    title: "Live Debate",
    description: "FIAT flow workspace for an in-progress round.",
    icon: MessageSquare,
  },
  {
    href: "/practice/debates",
    title: "Practice",
    description: "Drills, challenges, partners, and Practice vs AI.",
    icon: GraduationCap,
  },
  {
    href: "/tournament",
    title: "Tournaments",
    description: "Live Tabroom plus tournaments hosted here.",
    icon: Trophy,
  },
  {
    href: "/rank",
    title: "Rankings",
    description: "Team and school standings across circuits.",
    icon: Medal,
  },
]

/** Research: same five tool rows as the footer Research column / sidebar. */
const RESEARCH_LINKS: readonly HomepageNavLink[] = [
  {
    href: "/reason-editor",
    title: "My Outlines",
    description: "Personal docs and card editing in Debate Editor.",
    icon: FolderOpen,
  },
  {
    href: "/research/agents",
    title: "Researchers",
    description: "AI research agents for cutting and organizing evidence.",
    icon: Bot,
  },
  {
    href: "/research",
    title: "Teamwork",
    description: "Research coverage, briefings, and pre-round intelligence.",
    icon: Search,
  },
  {
    href: "/research/cards",
    title: "Shared Cites",
    description: "Shared evidence library and cite workspace.",
    icon: Library,
  },
  {
    href: "/topics",
    title: "Topics",
    description: "Topic areas, statistics, and resolution helpers.",
    icon: Compass,
  },
]

/**
 * Learn: footer Learn column (Introduction, Forums, Lectures, AI Journal, Blog,
 * Learn to Debate) plus Formats & Rules / Glossary from the sidebar docs pins.
 */
const LEARN_LINKS: readonly HomepageNavLink[] = [
  {
    href: "/docs",
    title: "Introduction",
    description: "Product guides, debate basics, and help.",
    icon: BookOpen,
    hardNavigate: true,
  },
  {
    href: "/news",
    title: "Forums",
    description: "Community forums and the news stream.",
    icon: Newspaper,
  },
  {
    href: "/lectures",
    title: "Lectures",
    description: "Strategy, topics, and introductory lectures.",
    icon: Presentation,
  },
  {
    href: "/journal",
    title: "AI Journal",
    description: "Essays and critiques from the Debate AI journal.",
    icon: Sparkles,
    hardNavigate: true,
  },
  {
    href: "/blog",
    title: "Blog",
    description: "Product notes, announcements, and short posts.",
    icon: Rss,
    hardNavigate: true,
  },
  {
    href: "/docs/debate-basics/debate-resource-links",
    title: "Learn to Debate",
    description: "Starter links and resources for new debaters.",
    icon: Library,
    hardNavigate: true,
  },
  {
    href: "/docs/debate-basics/formats-rules",
    title: "Formats & Rules",
    description: "PF, LD, Policy formats and speaking times.",
    icon: Scale,
    hardNavigate: true,
  },
  {
    href: "/docs/debate-basics/glossary",
    title: "Glossary",
    description: "Debate terms and jargon, plain language.",
    icon: BookOpen,
    hardNavigate: true,
  },
]

/** One workspace screenshot in the mega-menu side area. */
export interface HomepageMegaSideImage {
  src: string
  alt: string
  href: string
  title: string
}

/**
 * Dock Apps destinations as a secondary mega column — the four icons the app
 * dock already shows (not a restated Spaceship product catalog).
 */
export const HOMEPAGE_APPS_LINKS: readonly HomepageNavLink[] = [
  {
    href: "/videos",
    title: "Videos",
    description: "Round library and lecture shelves.",
    icon: Clapperboard,
  },
  {
    href: "/research/cards",
    title: "Shared",
    description: "Shared cites workspace from the dock.",
    icon: Share2,
  },
  {
    href: "/debate",
    title: "Debate",
    description: "Jump straight into the live flow workspace.",
    icon: MessageSquare,
  },
  {
    href: "/research/docs",
    title: "Research",
    description: "Full-screen research docs from the dock.",
    icon: FileText,
  },
]

/**
 * Side-area screenshots for the homepage mega menu: the same four Imgur
 * workspace images the features page already uses for LEARN, CARDS, FIAT,
 * and REASON. Each tile keeps the matching Apps destination and label so
 * the existing homepage links stay reachable.
 */
export const HOMEPAGE_MEGA_SIDE_IMAGES: readonly HomepageMegaSideImage[] =
  HOMEPAGE_APPS_LINKS.map((link, index) => {
    const workspace = README_SHOWCASE[index]!
    return {
      src: workspace.image,
      alt: `${workspace.name} — ${workspace.expansion}`,
      href: link.href,
      title: link.title,
    }
  })

/**
 * Topbar category order: Research, Learn, Debate — same three sections as
 * the footer / sidebar, listed left-to-right on the marketing header.
 */
export const HOMEPAGE_MEGA_CATEGORIES: readonly HomepageMegaCategory[] = [
  {
    id: "research",
    label: "Research",
    description: "Cut cards, coordinate prep, and manage outlines.",
    icon: Search,
    links: RESEARCH_LINKS,
  },
  {
    id: "learn",
    label: "Learn",
    description: "Docs, lectures, forums, and the AI Journal.",
    icon: BookOpen,
    links: LEARN_LINKS,
  },
  {
    id: "debate",
    label: "Debate",
    description: "Watch rounds, flow live, practice, and track standings.",
    icon: Clapperboard,
    links: DEBATE_LINKS,
  },
]

export const HOMEPAGE_MEGA_DEFAULT_CATEGORY_ID = HOMEPAGE_MEGA_CATEGORIES[0]!.id

const ABOUT_LINKS: readonly HomepageNavLink[] = [
  {
    href: "/about",
    title: "About Debate AI",
    description: "Purpose, mission, values, and why it is open source.",
    icon: Sparkles,
  },
  {
    href: "https://github.com/debate/debate-ai.com",
    title: "GitHub",
    description: "Source, issues, and contributions.",
    icon: SiGithub,
  },
  {
    href: "https://discord.gg/FmeEKc7uNP",
    title: "Discord",
    description: "Support and community chat.",
    icon: SiDiscord,
  },
  {
    href: "/legal/terms",
    title: "Terms of Service",
    description: "The agreement for using Debate AI.",
    icon: FileText,
  },
  {
    href: "/legal/privacy",
    title: "Privacy Policy",
    description: "How account and round data are handled.",
    icon: FileText,
  },
]

/**
 * Top-level homepage bar, left-to-right. Research / Learn / Debate each open
 * that category's mega panel; About is a compact list. Pricing is intentionally
 * omitted from this chrome (removed in #3003).
 */
export const HOMEPAGE_BAR: readonly HomepageBarItem[] = [
  {
    id: "research",
    label: "Research",
    variant: "mega",
    categoryId: "research",
  },
  {
    id: "learn",
    label: "Learn",
    variant: "mega",
    categoryId: "learn",
  },
  {
    id: "debate",
    label: "Debate",
    variant: "mega",
    categoryId: "debate",
  },
  {
    id: "about",
    label: "About",
    variant: "simple",
    links: ABOUT_LINKS,
  },
]

/** @deprecated Prefer {@link HOMEPAGE_BAR}; kept for older test imports. */
export const HOMEPAGE_NAV = HOMEPAGE_BAR

/** Flat list of every href the header reaches (for tests). */
export const HOMEPAGE_NAV_HREFS: readonly string[] = [
  ...HOMEPAGE_MEGA_CATEGORIES.flatMap((cat) => cat.links.map((l) => l.href)),
  ...HOMEPAGE_APPS_LINKS.map((l) => l.href),
  ...ABOUT_LINKS.map((l) => l.href),
]
