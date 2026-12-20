/**
 * @fileoverview Slim nav rows for the Teamwork secondary sidebar.
 *
 * Mirrors {@link RESEARCH_WORKSPACE_SECTIONS} (id / label / group / icon) without
 * importing the heavy panel modules — the sidebar mounts from the root layout.
 * `teamwork-sidebar-sections.test.ts` fails if these drift from the hub tabs.
 *
 * @module components/layout/app-sidebar/teamwork-sidebar-sections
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
  Smartphone,
  Star,
  TrendingUp,
  Trophy,
  Users,
  UserRound,
} from "lucide-react"

/** One leaf in the Teamwork secondary sidebar. */
export interface TeamworkSidebarSection {
  /** Also the `?section=` URL value. */
  id: string
  /** Row label (matches the hub tab). */
  label: string
  /** Lucide icon (matches the hub tab). */
  icon: LucideIcon
  /** Group heading above this row. */
  group: string
  /** Destination: `/research?section=<id>`. */
  href: string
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
  { id: "sprint", group: "Team & Research", label: "Sprint", icon: Presentation, href: teamworkSectionHref("sprint") },
  { id: "routing", group: "Team & Research", label: "Routing", icon: Inbox, href: teamworkSectionHref("routing") },
  { id: "quests", group: "Team & Research", label: "Quests", icon: CheckSquare, href: teamworkSectionHref("quests") },
  {
    id: "coverage",
    group: "Team & Research",
    label: "Research Coverage",
    icon: PieChart,
    href: teamworkSectionHref("coverage"),
  },
  { id: "review", group: "Team & Research", label: "Review", icon: MessageSquareText, href: teamworkSectionHref("review") },
  { id: "scoring", group: "Team & Research", label: "Scoring", icon: Gauge, href: teamworkSectionHref("scoring") },
  { id: "references", group: "Team & Research", label: "References", icon: BookMarked, href: teamworkSectionHref("references") },
  {
    id: "briefings",
    group: "Round Prep",
    label: "Pre-Round Briefings",
    icon: ClipboardList,
    href: teamworkSectionHref("briefings"),
  },
  {
    id: "strategy",
    group: "Round Prep",
    label: "Scout-to-Strategy",
    icon: Crosshair,
    href: teamworkSectionHref("strategy"),
  },
  {
    id: "opponents",
    group: "Round Prep",
    label: "Opponent Team Profiles",
    icon: Users,
    href: teamworkSectionHref("opponents"),
  },
  { id: "judges", group: "Round Prep", label: "Judge Profiles", icon: Gavel, href: teamworkSectionHref("judges") },
  {
    id: "workspace",
    group: "Coaching",
    label: "Coach Workspace",
    icon: Presentation,
    href: teamworkSectionHref("workspace"),
  },
  { id: "ai-coach", group: "Coaching", label: "AI Coach Mode", icon: Bot, href: teamworkSectionHref("ai-coach") },
  {
    id: "programs",
    group: "Coaching",
    label: "Coaching Programs",
    icon: CalendarCheck,
    href: teamworkSectionHref("programs"),
  },
  {
    id: "calendar",
    group: "Coaching",
    label: "Team Calendar",
    icon: CalendarDays,
    href: teamworkSectionHref("calendar"),
  },
  {
    id: "materials",
    group: "Coaching",
    label: "Coach Materials",
    icon: FolderOpen,
    href: teamworkSectionHref("materials"),
  },
  {
    id: "predictions",
    group: "Coaching",
    label: "Prediction Markets",
    icon: Coins,
    href: teamworkSectionHref("predictions"),
  },
  {
    id: "laptopless",
    group: "Coaching",
    label: "Laptop-less Debating",
    icon: Smartphone,
    href: teamworkSectionHref("laptopless"),
  },
  {
    id: "institute",
    group: "Coaching",
    label: "Debate Institute",
    icon: Users,
    href: teamworkSectionHref("institute"),
  },
  {
    id: "stickers",
    group: "Coaching",
    label: "Sticker Shop",
    icon: Gift,
    href: teamworkSectionHref("stickers"),
  },
  { id: "practice", group: "Practice", label: "Practice", icon: PlayCircle, href: teamworkSectionHref("practice") },
  { id: "practice-profile", group: "Practice", label: "Practice Profile", icon: UserRound, href: teamworkSectionHref("practice") },
  { id: "progress", group: "Progress & Rewards", label: "Progress", icon: Award, href: teamworkSectionHref("progress") },
  {
    id: "research-progress",
    group: "Progress & Rewards",
    label: "Research Progress",
    icon: TrendingUp,
    href: teamworkSectionHref("research-progress"),
  },
  { id: "rewards", group: "Progress & Rewards", label: "Rewards", icon: Trophy, href: teamworkSectionHref("rewards") },
  {
    id: "leaderboard",
    group: "Progress & Rewards",
    label: "Leaderboard",
    icon: Trophy,
    href: teamworkSectionHref("leaderboard"),
  },
  { id: "level", group: "Progress & Rewards", label: "Debater Level", icon: Star, href: teamworkSectionHref("level") },
]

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
