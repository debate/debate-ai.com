/**
 * @fileoverview A school's two-letter state, printed right after its wordmark
 * as the bare code ("TX": no parentheses, no dash). Rankings data spells the
 * state as a trailing tag in the school's name ("Greenhill School (TX)"), so
 * {@link splitSchoolState} also hands back the name without it.
 */

import { inferSchoolState } from "../schools/school-location"

/** `"Greenhill School (TX)"` → `{ name: "Greenhill School", state: "TX" }`; `state` is null when none is known. */
export function splitSchoolState(school: string): { name: string; state: string | null } {
  const name = school.replace(/\s*\([A-Za-z]{2}\)\s*$/, "").trim() || school
  return { name, state: inferSchoolState(school) }
}

/** The bare state code, or nothing for a school with no known state. */
export function SchoolStateCode({ state, className }: { state: string | null | undefined; className?: string }) {
  if (!state) return null
  return (
    <span data-school-state="" className={className ?? "shrink-0 text-xs font-medium text-muted-foreground"}>
      {state}
    </span>
  )
}
