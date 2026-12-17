/**
 * @fileoverview The `/tools` catalog entry a Research Workspace tab stands for.
 *
 * Six catalog tools (Debater Level, AI Coach Mode, Laptop-less Debating,
 * Coaching Programs, Team Calendar, Coach Materials) are not pages of their
 * own: their href opens a section of `/research` (`/research?section=programs`).
 * `/research` skips `ToolPageHeader` and the section intro card on purpose
 * (sidebar already names each section), so those tools are starred from the
 * command palette. `ResearchHub` still looks the active section up here so
 * opening it records the same href under Recent that the palette and `/tools`
 * use.
 *
 * Only catalog sections map this way: a section with no catalog entry
 * (Briefings, Review, …) is not a palette/tools favorite.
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
