/**
 * @fileoverview Teamwork's Practice tab data — labels, icons, groups.
 *
 * Kept free of panel mounts (and of `"use client"`) so section lists stay
 * cheap to import from tests and from {@link ResearchHub}.
 *
 * @module components/research/practice-sections
 */

import { PlayCircle } from "lucide-react"
import { panel, type HubSection } from "../hubs/hub-sections"
import type { PracticeSectionId } from "./practice-section-ids"

/** Label of the tab group the practice tab sits under. */
export const GROUP_PRACTICE = "Practice"

/**
 * Practice tab shown in Teamwork. The panels match the former Coach Workspace
 * Practice stage so `#panel-…` hashes keep landing on the same tools.
 */
export const PRACTICE_SECTIONS: readonly HubSection<PracticeSectionId>[] = [
  {
    id: "practice",
    group: GROUP_PRACTICE,
    label: "Practice",
    icon: PlayCircle,
    description:
      "Run practice rounds between tournaments: group lessons, challenge other debaters or volunteer to judge, simulated rounds, rounds against the AI, and word-count speeches.",
    guide: "practice-tools",
    panels: [
      panel("Group Lessons"),
      panel("Practice Partners", "/practice/debates?section=partners"),
      panel("Practice Round Simulator", "/practice"),
      panel("Practice vs AI", "/practice/versus-ai"),
      panel("Word-Count Speeches", "/word-count"),
      panel("AI Judge Decision", "/practice/judge-decision"),
      panel("Forums", "/news"),
    ],
  },
]

/** True when `id` is one of the {@link PRACTICE_SECTIONS} tab ids. */
export function isPracticeSectionId(id: string): id is PracticeSectionId {
  return PRACTICE_SECTIONS.some((entry) => entry.id === id)
}
