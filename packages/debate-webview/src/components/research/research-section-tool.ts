/**
 * @fileoverview The `/tools` catalog entry a Research Workspace tab stands for.
 *
 * Six catalog tools (Debater Level, AI Coach Mode, Laptop-less Debating,
 * Coaching Programs, Team Calendar, Coach Materials) are not pages of their
 * own: their href opens a tab of `/research` (`/research?section=programs`).
 * `/research` skips `ToolPageHeader` on purpose, so those tools had no header
 * star — the command palette was the only place to star them. `ResearchHub`
 * now looks the active tab up here and puts a `FavoriteToolButton` in that
 * tab's intro card, starring the same href the palette and `/tools` use.
 *
 * Only tabs that are catalog tools get a star: a tab with no catalog entry
 * (Briefings, Review, …) would be a favorite the palette and `/tools` can't
 * show.
 *
 * @module components/research/research-section-tool
 */

import { ALL_TOOLS, type Tool } from "../../routes/tools/tool-groups"

/** The href a `/research` tab opens: `/research?section=<id>`. */
export function researchSectionHref(sectionId: string): string {
  return `/research?section=${sectionId}`
}

/**
 * The catalog tool whose href opens `sectionId`'s tab, or `null` when that
 * tab is not a `/tools` catalog entry.
 *
 * @param sectionId - A `/research` tab id (`programs`, `level`, …).
 * @param tools - The catalog to search; defaults to {@link ALL_TOOLS}.
 */
export function researchSectionTool(sectionId: string, tools: readonly Tool[] = ALL_TOOLS): Tool | null {
  const href = researchSectionHref(sectionId)
  return tools.find((tool) => tool.href === href) ?? null
}
