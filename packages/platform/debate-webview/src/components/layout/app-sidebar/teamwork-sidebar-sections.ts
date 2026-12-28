/**
 * @fileoverview Slim nav rows for the Teamwork secondary sidebar.
 *
 * Mirrors {@link RESEARCH_WORKSPACE_SECTIONS} (id, label, group, href) plus
 * standalone Teamwork destinations (such as Outlines Market at
 * `/research/market`). `teamworkSidebarGroups()` splits into contiguous group
 * runs, in order. `TEAMWORK_SIDEBAR_SECTIONS` carries each row's `description`,
 * shown as the tooltip text when hovering.
 */

import type { LucideIcon } from "lucide-react"
import {
  Award,
  BookMarked,
  Bot,
  CalendarCheck,
  CalendarDays,
  CheckSquare,
  ClipboardList,
  Coins,
  Crosshair,
  FolderOpen,
  Gauge,
  Gavel,
  Gift,
  Inbox,
  MessageSquareText,
  PieChart,
  PlayCircle,
  Presentation,
  ShoppingBag,
  Smartphone,
  Star,
  TrendingUp,
  Trophy,
  Users,
} from "lucide-react"

/** One leaf in the Teamwork secondary sidebar. */
export interface TeamworkSidebarSection {
  /** Also the `?section=` URL value for hub tabs, or a stable row slug for standalone routes. */
  id: string
  /** Row label (matches the hub tab for `/research?section=` rows). */
  label: string
  /** Lucide icon (matches the hub tab for `/research?section=` rows). */
  icon: LucideIcon
  /** Group heading above this row. */
  group: string
  /** Destination: `/research?section=<id>` for hub tabs, or a standalone route such as `/research/market`. */
  href: string
  /** One sentence describing what this section does, shown on hover. */
  description: string
}

/** Group headings, in sidebar order. */
export const TEAMWORK_SIDEBAR_GROUPS = [
  "Team & Research",
  "Round Prep",
  "Coaching",
  "Practice",
  "Progress & Rewards",
] as const

export type TeamworkSidebarGroup = (typeof TEAMWORK_SIDEBAR_GROUPS)[number]

/** Hub tab → `/research?section=<id>` (same pattern as `researchSectionHref`). */
export function teamworkSectionHref(sectionId: string): string {
  return `/research?section=${sectionId}`
}

/**
 * Every Teamwork hub tab as a secondary-sidebar row, in strip order.
 * Keep in lockstep with `RESEARCH_WORKSPACE_SECTIONS` in `ResearchHub.tsx`.
 */
export const TEAMWORK_SIDEBAR_SECTIONS: readonly TeamworkSidebarSection[] = [
  { id: "sprint", group: "Team & Research", label: "Sprint", icon: Presentation, href: teamworkSectionHref("sprint"), description: "Work a topic together: the prep room, the sprint composition, live prep notes, and the brainstorm board." },
  { id: "routing", group: "Team & Research", label: "Routing", icon: Inbox, href: teamworkSectionHref("routing"), description: "Research tasks routed to contributors by skill level, grouped by topic, with peer verification." },
  { id: "quests", group: "Team & Research", label: "Quests", icon: CheckSquare, href: teamworkSectionHref("quests"), description: "Daily team goals, quest streaks, and squad challenges that keep the sprint moving." },
  {
    id: "coverage",
    group: "Team & Research",
    label: "Research Coverage",
    icon: PieChart,
    href: teamworkSectionHref("coverage"),
    description: "Start here: which arguments are well-covered, thin, or missing, so the squad knows where to work.",
  },
  { id: "review", group: "Team & Research", label: "Review", icon: MessageSquareText, href: teamworkSectionHref("review"), description: "Move submitted cards through peer review: comment, request changes, approve, publish." },
  { id: "scoring", group: "Team & Research", label: "Scoring", icon: Gauge, href: teamworkSectionHref("scoring"), description: "Score cards for relevance, clarity, uniqueness, evidence quality, and usability." },
  { id: "references", group: "Team & Research", label: "References", icon: BookMarked, href: teamworkSectionHref("references"), description: "The sources you starred from the docs' References panels: filter them, open them, copy a citation." },
  {
    id: "market",
    group: "Team & Research",
    label: "Outlines Market",
    icon: ShoppingBag,
    href: "/research/market",
    description: "Sell your research files or buy other debaters'; every file's table of contents is a free preview.",
  },
  {
    id: "briefings",
    group: "Round Prep",
    label: "Pre-Round Briefings",
    icon: ClipboardList,
    href: teamworkSectionHref("briefings"),
    description: "One briefing per upcoming round: opponent scouting, judge tendencies, head-to-head record, and team prep notes.",
  },
  {
    id: "strategy",
    group: "Round Prep",
    label: "Scout-to-Strategy",
    icon: Crosshair,
    href: teamworkSectionHref("strategy"),
    description: "Turn the saved opponent and judge profiles into a ranked list of case options and a matchup risk level.",
  },
  {
    id: "opponents",
    group: "Round Prep",
    label: "Opponent Team Profiles",
    icon: Users,
    href: teamworkSectionHref("opponents"),
    description: "Records, Aff/Neg side tendencies, and the arguments and cases each scouted team runs most.",
  },
  { id: "judges", group: "Round Prep", label: "Judge Profiles", icon: Gavel, href: teamworkSectionHref("judges"), description: "Side-vote bias, average speaker points, speed tolerance, and theory receptiveness for every saved judge." },
  {
    id: "workspace",
    group: "Coaching",
    label: "Coach Workspace",
    icon: Presentation,
    href: teamworkSectionHref("workspace"),
    description: "Every round and coaching panel, grouped by the stage of a round: flow, coaching, prep, and scouting.",
  },
  { id: "ai-coach", group: "Coaching", label: "AI Coach Mode", icon: Bot, href: teamworkSectionHref("ai-coach"), description: "Extension, refutation, collapse, and weighing prompts generated from each round's flow." },
  {
    id: "programs",
    group: "Coaching",
    label: "Coaching Programs",
    icon: CalendarCheck,
    href: teamworkSectionHref("programs"),
    description: "Group coaching spaces scoped to a squad roster, with roster analytics and drill reviews.",
  },
  {
    id: "calendar",
    group: "Coaching",
    label: "Team Calendar",
    icon: CalendarDays,
    href: teamworkSectionHref("calendar"),
    description: "Schedule research tasks, assignments, deadlines, and group-only virtual tournaments for each group you coach.",
  },
  {
    id: "materials",
    group: "Coaching",
    label: "Coach Materials",
    icon: FolderOpen,
    href: teamworkSectionHref("materials"),
    description: "Upload grounding materials for the team coach AI and preview which ones answer a question.",
  },
  {
    id: "predictions",
    group: "Coaching",
    label: "Prediction Markets",
    icon: Coins,
    href: teamworkSectionHref("predictions"),
    description: "Bet play-money points on who wins a debate, who wins a tournament, and whose team rating goes up.",
  },
  {
    id: "laptopless",
    group: "Coaching",
    label: "Laptop-less Debating",
    icon: Smartphone,
    href: teamworkSectionHref("laptopless"),
    description: "Round-day setup for debating off just a phone: the recommended gear and a step-by-step prep, flow, and speaking guide.",
  },
  {
    id: "institute",
    group: "Coaching",
    label: "Debate Institute",
    icon: Users,
    href: teamworkSectionHref("institute"),
    description: "Run your own debate camp online: daily instruction videos, live video chats, squad assignments, research tasks, and custom tournaments — all on your schedule.",
  },
  {
    id: "stickers",
    group: "Coaching",
    label: "Sticker Shop",
    icon: Gift,
    href: teamworkSectionHref("stickers"),
    description: "Buy printed laptop stickers with your debater level logo, name, judge, and tournament.",
  },
  {
    id: "practice",
    group: "Practice",
    label: "Practice",
    icon: PlayCircle,
    href: teamworkSectionHref("practice"),
    description: "Run practice rounds between tournaments: group lessons, challenge other debaters or volunteer to judge, simulated rounds, rounds against the AI, and word-count speeches.",
  },
  { id: "progress", group: "Progress & Rewards", label: "Progress", icon: Award, href: teamworkSectionHref("progress"), description: "Each contributor's history, task completion rate, and unlock tier." },
  {
    id: "research-progress",
    group: "Progress & Rewards",
    label: "Research Progress",
    icon: TrendingUp,
    href: teamworkSectionHref("research-progress"),
    description: "Each contributor's contribution history and per-topic task completion.",
  },
  { id: "rewards", group: "Progress & Rewards", label: "Rewards", icon: Trophy, href: teamworkSectionHref("rewards"), description: "Recognition for the work: the leaderboard, awards, the contributions feed, and revision rewards." },
  { id: "leaderboard", group: "Progress & Rewards", label: "Leaderboard", icon: Trophy, href: teamworkSectionHref("leaderboard"), description: "Rank contributors by helpfulness score, tier, badges, and quest streak." },
  { id: "level", group: "Progress & Rewards", label: "Debater Level", icon: Star, href: teamworkSectionHref("level"), description: "Level up like a video game: earn XP for cutting cards, redoing rebuttals, and practice rounds." },
]

/**
 * True when `section` is a `/research?section=<id>` hub tab rather than a
 * standalone destination such as `/research/market`.
 */
export function isTeamworkHubSection(section: TeamworkSidebarSection): boolean {
  return section.href === teamworkSectionHref(section.id)
}

/**
 * Resolves the active sidebar row id for the current `pathname` and query.
 * Standalone routes (such as `/research/market` and its detail pages) win over
 * `?section=` and the default first-tab fallback.
 */
export function activeTeamworkSidebarSectionId(
  pathname: string | null | undefined,
  sectionParam: string | null | undefined,
): string | null {
  const normalized = pathname
    ? pathname.split("?")[0]?.split("#")[0]?.replace(/\/+$/, "") || "/"
    : null
  if (normalized) {
    const standalone = TEAMWORK_SIDEBAR_SECTIONS.find(
      (section) =>
        !isTeamworkHubSection(section) &&
        (normalized === section.href || normalized.startsWith(`${section.href}/`)),
    )
    if (standalone) return standalone.id
  }
  return sectionParam ?? TEAMWORK_SIDEBAR_SECTIONS[0]?.id ?? null
}

/**
 * Splits {@link TEAMWORK_SIDEBAR_SECTIONS} into contiguous group runs, in order.
 */
export function teamworkSidebarGroups(): {
  label: TeamworkSidebarGroup
  sections: readonly TeamworkSidebarSection[]
}[] {
  return TEAMWORK_SIDEBAR_GROUPS.map((label) => ({
    label,
    sections: TEAMWORK_SIDEBAR_SECTIONS.filter((section) => section.group === label),
  }))
}
