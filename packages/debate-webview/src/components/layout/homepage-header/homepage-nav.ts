/**
 * @fileoverview Nav data for the homepage marketing mega-menu topbar.
 *
 * Destinations are the same routes the sidebar, dock menus, and
 * {@link SiteFooter} already reach — restated here with short descriptions
 * so a mega-menu row can show icon + title + blurb without importing the
 * whole sidebar tree. Featured "latest" cards are curated journal / docs /
 * news destinations (there is no blog feed API on the marketing header).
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
  Scale,
  Search,
  Sparkles,
  Trophy,
  Users,
  type LucideIcon,
} from "lucide-react"
import { SiDiscord, SiGithub } from "@icons-pack/react-simple-icons"

/** One row in a mega-menu column: icon, title, description, destination. */
export interface HomepageNavLink {
  href: string
  title: string
  description: string
  icon: LucideIcon | typeof SiGithub | typeof SiDiscord
  /** Full page load for docs / journal routes outside the app shell. */
  hardNavigate?: boolean
}

/** Featured card in a Resources-style side panel. */
export interface HomepageFeaturedPost {
  href: string
  title: string
  description: string
  category: string
  hardNavigate?: boolean
}

/** Top-level nav item. `links` omitted means a plain link / action (Pricing). */
export interface HomepageNavItem {
  id: string
  label: string
  /**
   * Mega-menu layout:
   * - `two-column` — icon+title+description grid (Products, Services)
   * - `resources` — left link list + right featured posts panel
   * - `simple` — compact list (About)
   * - `none` — no dropdown (Pricing opens the subscription dialog)
   */
  variant: "two-column" | "resources" | "simple" | "none"
  links?: readonly HomepageNavLink[]
  featured?: {
    heading: string
    posts: readonly HomepageFeaturedPost[]
    viewAllHref: string
    viewAllLabel: string
    viewAllHardNavigate?: boolean
  }
  footer?: { href: string; label: string; hardNavigate?: boolean }
}

/** Products: core Debate AI surfaces a visitor reaches from the homepage. */
const PRODUCT_LINKS: readonly HomepageNavLink[] = [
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
    href: "/research",
    title: "Prep Tools",
    description: "Research coverage, briefings, and pre-round intelligence.",
    icon: Search,
  },
  {
    href: "/research/agents",
    title: "Researchers",
    description: "AI research agents for cutting and organizing evidence.",
    icon: Bot,
  },
  {
    href: "/practice/debates",
    title: "Practice",
    description: "Drills, challenges, partners, and Practice vs AI.",
    icon: GraduationCap,
  },
  {
    href: "/reason-editor",
    title: "My Outlines",
    description: "Personal docs and card editing in Debate Editor.",
    icon: FolderOpen,
  },
]

/** Services: coaching, teams, tournaments, and standings. */
const SERVICE_LINKS: readonly HomepageNavLink[] = [
  {
    href: "/research?section=ai-coach",
    title: "AI Coach",
    description: "Coaching mode that reviews speeches and drills.",
    icon: Sparkles,
  },
  {
    href: "/research?section=programs",
    title: "Coaching Programs",
    description: "Coach-run programs, calendars, and materials.",
    icon: Users,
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
  {
    href: "/topics",
    title: "Topics",
    description: "Topic areas, statistics, and resolution helpers.",
    icon: Compass,
  },
  {
    href: "/research/cards",
    title: "Shared Cites",
    description: "Shared evidence library and cite workspace.",
    icon: Library,
  },
]

/** Resources: docs, learning, news — left column of the Resources mega menu. */
const RESOURCE_LINKS: readonly HomepageNavLink[] = [
  {
    href: "/docs",
    title: "Documentation",
    description: "Product guides, debate basics, and help.",
    icon: BookOpen,
    hardNavigate: true,
  },
  {
    href: "/docs/features",
    title: "Feature guides",
    description: "How each surface works, for debaters.",
    icon: FileText,
    hardNavigate: true,
  },
  {
    href: "/lectures",
    title: "Lectures",
    description: "Strategy, topics, and introductory lectures.",
    icon: Presentation,
  },
  {
    href: "/news",
    title: "Forums & news",
    description: "Community forums and the news stream.",
    icon: Newspaper,
  },
  {
    href: "/docs/debate-basics/formats-rules",
    title: "Formats & rules",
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

/** Curated “latest” cards for the Resources side panel. */
const FEATURED_POSTS: readonly HomepageFeaturedPost[] = [
  {
    href: "/journal/critiques",
    title: "Synergy Slayer of Critiques",
    description: "Decision-frames that keep theory from crowding out clash.",
    category: "AI Journal",
    hardNavigate: true,
  },
  {
    href: "/journal/collective-consciousness",
    title: "Collective Consciousness",
    description: "Debate interfaces and self-organizing reasoning.",
    category: "AI Journal",
    hardNavigate: true,
  },
  {
    href: "/docs/features/plugin-tools",
    title: "Plugin tools",
    description: "How Debate AI plug-in surfaces fit into prep.",
    category: "Docs",
    hardNavigate: true,
  },
]

const ABOUT_LINKS: readonly HomepageNavLink[] = [
  {
    href: "/about",
    title: "About Debate AI",
    description: "Who builds the product and why it is open source.",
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
 * Top-level homepage nav, left-to-right. Pricing has no dropdown — the header
 * opens the in-app subscription dialog instead.
 */
export const HOMEPAGE_NAV: readonly HomepageNavItem[] = [
  {
    id: "products",
    label: "Products",
    variant: "two-column",
    links: PRODUCT_LINKS,
    footer: { href: "/practice/features", label: "Browse all features" },
  },
  {
    id: "services",
    label: "Services",
    variant: "two-column",
    links: SERVICE_LINKS,
  },
  {
    id: "pricing",
    label: "Pricing",
    variant: "none",
  },
  {
    id: "resources",
    label: "Resources",
    variant: "resources",
    links: RESOURCE_LINKS,
    featured: {
      heading: "Latest from Debate",
      posts: FEATURED_POSTS,
      viewAllHref: "/journal",
      viewAllLabel: "View AI Journal",
      viewAllHardNavigate: true,
    },
  },
  {
    id: "about",
    label: "About",
    variant: "simple",
    links: ABOUT_LINKS,
  },
]

/** Flat list of every href the header reaches (for tests). */
export const HOMEPAGE_NAV_HREFS: readonly string[] = [
  ...HOMEPAGE_NAV.flatMap((item) => [
    ...(item.links?.map((l) => l.href) ?? []),
    ...(item.featured?.posts.map((p) => p.href) ?? []),
    ...(item.footer ? [item.footer.href] : []),
    ...(item.featured ? [item.featured.viewAllHref] : []),
  ]),
]
