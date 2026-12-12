"use client"

/**
 * @fileoverview Back-compat shim for the former `/coaching` tabbed page.
 *
 * Coaching tools now live under Prep Tools (`/research`) as the "Coaching"
 * tab group — see {@link ResearchHub} and `components/research/CoachPanels.tsx`.
 * This module re-exports the section helpers tests and deep links still import,
 * and mounts {@link ResearchHub} so the webview `/coaching` route (and old
 * `?section=` links before the Next redirect) still render the merged hub.
 *
 * @module components/coach/CoachingWorkspace
 */

import { ResearchHub } from "../research/ResearchHub"
import { COACHING_SECTIONS } from "../research/coaching-sections"
import { coachingHref, type CoachingSectionId } from "../research/coaching-section-ids"
import { preferredCoachingSection } from "../research/coaching-preferred-section"

export {
  COACHING_SECTIONS,
  coachingHref,
  preferredCoachingSection,
  type CoachingSectionId,
}

/** Props for {@link CoachingWorkspace}. */
export interface CoachingWorkspaceProps {
  /** Tab to open when the URL names none (the old route's tab, outside Next). */
  initialSection?: CoachingSectionId
}

/**
 * Renders Prep Tools opened on a coaching tab — the old `/coaching` page.
 *
 * @param props - See {@link CoachingWorkspaceProps}.
 */
export function CoachingWorkspace({ initialSection }: CoachingWorkspaceProps) {
  return <ResearchHub initialSection={initialSection} />
}

export default CoachingWorkspace
