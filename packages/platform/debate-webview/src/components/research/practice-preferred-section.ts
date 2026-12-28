/**
 * @fileoverview Pure helper: detects legacy Teamwork Practice-section and
 * Coach Workspace Practice-stage URLs (`/research?section=practice`,
 * `/research?section=workspace&stage=practice`, `/research?stage=practice`)
 * and builds their new destination under the Practice sidebar
 * (`/practice/debates?section=practice`), carrying extra query params such as
 * `&versusRound=` across.
 *
 * Kept free of React so unit tests can call it without mounting the hub.
 *
 * @module components/research/practice-preferred-section
 */

import { PRACTICE_DEBATES_HREF } from "../practice/practice-debates-sections"
import type { PracticeSectionId } from "../practice/practice-sections"

/** Same query key as `COACH_STAGE_PARAM` in `CoachHub`. */
const STAGE_PARAM = "stage"

/**
 * True when the URL is an old Coach Workspace Practice-stage link that used
 * to open the hub's Practice stage.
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
 * Returns `"practice"` when a `/research` URL targets the Practice section
 * that moved to the Practice sidebar (`/practice/debates?section=practice`).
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

/**
 * Builds the `/practice/debates?section=practice` destination for a legacy
 * `/research` Practice link, carrying extra params (like `versusRound`) and
 * dropping `stage=practice`. Returns `null` for ordinary Teamwork URLs.
 */
export function legacyPracticeRedirectHref(
  params: Pick<URLSearchParams, "get" | "toString"> | null | undefined,
  hash = "",
): string | null {
  if (!preferredPracticeSection(params)) return null
  const next = new URLSearchParams(params?.toString() ?? "")
  next.set("section", "practice")
  if (next.get(STAGE_PARAM) === "practice") next.delete(STAGE_PARAM)
  const query = next.toString()
  return `${PRACTICE_DEBATES_HREF}${query ? `?${query}` : ""}${hash}`
}
