/**
 * @fileoverview Slim nav rows for the Practice secondary sidebar.
 *
 * Mirrors {@link PRACTICE_DEBATES_SECTIONS} (id, label, group, href).
 * `practiceSidebarGroups()` splits into contiguous group runs, in order.
 */

import type { LucideIcon } from "lucide-react"
import { Award, BarChart3, Dumbbell, Handshake, PlayCircle, Scale, Users } from "lucide-react"
import { practiceDebatesHref, type PracticeDebatesSectionId } from "../../practice/practice-debates-sections"

/** One leaf in the Practice secondary sidebar. */
export interface PracticeSidebarSection {
  /** Also the `?section=` URL value. */
  id: PracticeDebatesSectionId
  /** Row label (matches the hub section). */
  label: string
  /** Lucide icon (matches the hub section). */
  icon: LucideIcon
  /** Group heading above this row. */
  group: PracticeSidebarGroup
  /** Destination: `/practice/debates?section=<id>`. */
  href: string
  /** One sentence describing what this section does, shown on hover. */
  description: string
}

/** Group headings, in sidebar order. Practice sits after Topics. */
export const PRACTICE_SIDEBAR_GROUPS = ["Practice Debates", "Practice"] as const

export type PracticeSidebarGroup = (typeof PRACTICE_SIDEBAR_GROUPS)[number]

/**
 * Every Practice hub section as a secondary-sidebar row, in sidebar order.
 * Keep in lockstep with `PRACTICE_DEBATES_SECTIONS` in `PracticeDebates.tsx`.
 */
export const PRACTICE_SIDEBAR_SECTIONS: readonly PracticeSidebarSection[] = [
  {
    id: "challenges",
    group: "Practice Debates",
    label: "Online Challenges",
    icon: Award,
    href: practiceDebatesHref("challenges"),
    description:
      "Challenge another player or the AI to a written debate on any resolution, in any format, and earn XP, win-streak boosts and trophies.",
  },
  {
    id: "drills",
    group: "Practice Debates",
    label: "Practice Drills",
    icon: Dumbbell,
    href: practiceDebatesHref("drills"),
    description:
      "Rebuttal Redos your judges assign after each round (earn fiat points), Rebuttal Playlists of the greatest rounds — redo the Aff or Neg rebuttal paired with another student or the AI — plus overview, frontline, cross-ex and collapse drills from each round's flow.",
  },
  {
    id: "partners",
    group: "Practice Debates",
    label: "Practice Partners",
    icon: Handshake,
    href: practiceDebatesHref("partners"),
    description:
      "Challenge other debaters to a virtual practice round, or volunteer to debate, judge or coach.",
  },
  {
    id: "topics",
    group: "Practice Debates",
    label: "Topic Sign-ups",
    icon: Users,
    href: practiceDebatesHref("topics"),
    description:
      "Sign up to debate any past resolution or philosophical topic, find partners and start a research squad for it, and add new research for everyone debating it.",
  },
  {
    id: "judges",
    group: "Practice Debates",
    label: "Judge Sign-ups",
    icon: Scale,
    href: practiceDebatesHref("judges"),
    description:
      "Sign up to judge tournaments on upcoming circuit weekends, answer hire requests, and hire judges for your own tournament from the Judge Pool.",
  },
  {
    id: "statistics",
    group: "Practice Debates",
    label: "Topics",
    icon: BarChart3,
    href: practiceDebatesHref("statistics"),
    description:
      "Every season's debate resolutions and research areas, plus the topic poll. Click a resolution to sign up to debate it.",
  },
  {
    id: "practice",
    group: "Practice",
    label: "Practice",
    icon: PlayCircle,
    href: practiceDebatesHref("practice"),
    description:
      "Run practice rounds between tournaments: group lessons, challenge other debaters or volunteer to judge, simulated rounds, rounds against the AI, and word-count speeches.",
  },
]

/**
 * Splits {@link PRACTICE_SIDEBAR_SECTIONS} into contiguous group runs, in order.
 */
export function practiceSidebarGroups(): {
  label: PracticeSidebarGroup
  sections: readonly PracticeSidebarSection[]
}[] {
  return PRACTICE_SIDEBAR_GROUPS.map((label) => ({
    label,
    sections: PRACTICE_SIDEBAR_SECTIONS.filter((section) => section.group === label),
  }))
}
