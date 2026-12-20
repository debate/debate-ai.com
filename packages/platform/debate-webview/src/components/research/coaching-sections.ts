/**
 * @fileoverview Teamwork's Coaching tab strip data — labels, icons, groups.
 *
 * Kept free of panel mounts (and of `"use client"`) so section lists stay
 * cheap to import from tests and from {@link ResearchHub}.
 *
 * @module components/research/coaching-sections
 */

import { Bot, CalendarCheck, CalendarDays, Coins, FolderOpen, Gift, Presentation, Smartphone, Users } from "lucide-react"
import { panel, type HubSection } from "../hubs/hub-sections"
import type { CoachingSectionId } from "./coaching-section-ids"

/** Label of the tab group the coaching tabs sit under. */
export const GROUP_COACHING = "Coaching"

/**
 * Coaching tabs shown in Teamwork. Order matches the former Coaching page
 * (hub first, then the tools the sidebar used to reach through it).
 */
export const COACHING_SECTIONS: readonly HubSection<CoachingSectionId>[] = [
  {
    id: "workspace",
    group: GROUP_COACHING,
    label: "Coach Workspace",
    icon: Presentation,
    description: "Every round and coaching panel, grouped by the stage of a round: flow, coaching, prep, and scouting.",
    guide: "training-tools",
    panels: [panel("Coach Workspace")],
  },
  {
    id: "ai-coach",
    group: GROUP_COACHING,
    label: "AI Coach Mode",
    icon: Bot,
    description: "Extension, refutation, collapse, and weighing prompts generated from each round's flow.",
    guide: "training-tools",
    panels: [panel("AI Coach Mode")],
  },
  {
    id: "programs",
    group: GROUP_COACHING,
    label: "Coaching Programs",
    icon: CalendarCheck,
    description: "Group coaching spaces scoped to a squad roster, with roster analytics and drill reviews.",
    guide: "training-tools",
    panels: [panel("Coaching Programs")],
  },
  {
    id: "calendar",
    group: GROUP_COACHING,
    label: "Team Calendar",
    icon: CalendarDays,
    description: "Schedule research tasks, assignments, deadlines, and group-only virtual tournaments for each group you coach.",
    guide: "training-tools",
    panels: [panel("Team Calendar")],
  },
  {
    id: "materials",
    group: GROUP_COACHING,
    label: "Coach Materials",
    icon: FolderOpen,
    description: "Upload grounding materials for the team coach AI and preview which ones answer a question.",
    guide: "training-tools",
    panels: [panel("Coach Materials")],
  },
  {
    id: "predictions",
    group: GROUP_COACHING,
    label: "Prediction Markets",
    icon: Coins,
    description: "Bet play-money points on who wins a debate, who wins a tournament, and whose team rating goes up.",
    guide: "practice-tools",
    panels: [panel("Prediction Markets", "/practice/predictions")],
  },
  {
    id: "laptopless",
    group: GROUP_COACHING,
    label: "Laptop-less Debating",
    icon: Smartphone,
    description: "Round-day setup for debating off just a phone: the recommended gear and a step-by-step prep, flow, and speaking guide.",
    guide: "training-tools",
    panels: [panel("Laptop-less Debating")],
  },
  {
    id: "institute",
    group: GROUP_COACHING,
    label: "Debate Institute",
    icon: Users,
    description: "Run your own debate camp online: daily instruction videos, live video chats, squad assignments, research tasks, and custom tournaments — all on your schedule.",
    guide: "training-tools",
    panels: [panel("Debate Institute")],
  },
  {
    id: "stickers",
    group: GROUP_COACHING,
    label: "Sticker Shop",
    icon: Gift,
    description: "Buy printed laptop stickers with your debater level logo, name, judge, and tournament.",
    guide: "training-tools",
    panels: [panel("Sticker Shop")],
  },
]

/** True when `id` is one of the {@link COACHING_SECTIONS} tab ids. */
export function isCoachingSectionId(id: string): id is CoachingSectionId {
  return COACHING_SECTIONS.some((entry) => entry.id === id)
}
