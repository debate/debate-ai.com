/**
 * @fileoverview Pure helper: which Practice tab a Teamwork deep link should
 * open when an old Coach Workspace Practice-stage URL is still in use.
 *
 * `?section=workspace&stage=practice` used to open the hub's Practice stage.
 * That stage now lives on Teamwork's Practice tab, so those links (and
 * `?stage=practice` with no other tab) open Practice instead.
 *
 * Kept free of React so unit tests can call it without mounting the hub.
 *
 * @module components/research/practice-preferred-section
 */

import type { PracticeSectionId } from "./practice-section-ids"

/** Same query key as `COACH_STAGE_PARAM` in `CoachHub`. */
const STAGE_PARAM = "stage"

/**
 * True when the URL is an old Practice-stage link that should open Teamwork's
 * Practice tab rather than the Coach Workspace.
 *
 * @param params - The page's query string.
 */
export function isLegacyPracticeStageLink(
  params: Pick<URLSearchParams, "get"> | null | undefined,
): boolean {
  if (params?.get(STAGE_PARAM) !== "practice") return false
  const section = params.get("section")
  return !section || section === "workspace" || section === "practice"
}

/**
 * The tab a URL should open for Practice deep links, ahead of the remembered
 * one.
 *
 * @param params - The page's query string.
 */
export function preferredPracticeSection(
  params: Pick<URLSearchParams, "get"> | null | undefined,
): PracticeSectionId | undefined {
  if (params?.get("section") === "practice") return "practice"
  if (isLegacyPracticeStageLink(params)) return "practice"
  return undefined
}
