/**
 * @fileoverview Pure helper: which Coaching tab a Teamwork deep link
 * should open when `?section=` does not already name a hub tab.
 *
 * Kept free of React so unit tests can call it without mounting the hub.
 * Stage ids mirror `CoachHub`'s `CoachStageId` / `isCoachStageId`.
 *
 * @module components/research/coaching-preferred-section
 */

import type { CoachingSectionId } from "./coaching-section-ids"

/** Same query key as `COACH_MATERIAL_LINK_PARAM` in debate-speech-writer. */
const MATERIAL_PARAM = "material"

/** Same query key as `COACH_STAGE_PARAM` in `CoachHub`. */
const STAGE_PARAM = "stage"

/** Coach Workspace stage ids (also accepted as a legacy `?section=` value). */
const COACH_STAGE_IDS = new Set(["flow", "coaching", "prep", "scouting"])

/**
 * The tab a URL without a known Teamwork `?section=` should open for
 * coaching deep links, ahead of the remembered one.
 *
 * - A pre-tabs stage link (`?section=scouting`) or a `?stage=` link names a
 *   Coach Workspace stage, so it opens the hub. `practice` moved to the
 *   Practice sidebar (`/practice/debates?section=practice`), not a hub stage.
 * - A coach material deep link (`?material=<id>`) with neither opens Coach
 *   Materials.
 * - Otherwise the route's own tab (`initialSection`), if any.
 *
 * @param params - The page's query string.
 * @param initialSection - The route's tab, when it has one.
 */
export function preferredCoachingSection(
  params: Pick<URLSearchParams, "get"> | null | undefined,
  initialSection?: CoachingSectionId,
): CoachingSectionId | undefined {
  const section = params?.get("section")
  const stage = params?.get(STAGE_PARAM)
  if ((section && COACH_STAGE_IDS.has(section)) || (stage && COACH_STAGE_IDS.has(stage))) {
    return "workspace"
  }
  if (params?.get(MATERIAL_PARAM)?.trim()) return "materials"
  return initialSection
}
