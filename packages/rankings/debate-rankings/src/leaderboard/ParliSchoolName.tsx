/**
 * @fileoverview A Parli ranking's school as its wordmark when one exists,
 * otherwise the current school name. High school lists use high school
 * wordmarks only (NPDL "Berkeley" is Berkeley High, never Cal); college
 * lists use college wordmarks only.
 * @module leaderboard/ParliSchoolName
 */

"use client"

import { getCollegeWordmark, getHighSchoolWordmark } from "./lib/schoolLogos"
import { useShowSchoolLogos } from "./lib/school-art-settings"

export type ParliSchoolLevel = "high-school" | "college"
export type ParliSchoolNameVariant = "row" | "cell" | "inline"

/**
 * A school's wordmark logo in place of its name, or the plain text name for a
 * school with no wordmark (or while Settings has school logos off). The name
 * stays in the page as screen-reader text beside the wordmark.
 */
export function ParliSchoolName({
  school,
  level = "high-school",
  variant = "row",
}: {
  school: string
  level?: ParliSchoolLevel
  variant?: ParliSchoolNameVariant
}) {
  const showLogos = useShowSchoolLogos()
  const wordmark = showLogos
    ? level === "college"
      ? getCollegeWordmark(school)
      : getHighSchoolWordmark(school)
    : null
  if (!wordmark || typeof wordmark === "function") {
    if (variant === "row") return <span className="min-w-0 flex-1 truncate font-medium">{school}</span>
    return <>{school}</>
  }
  const src = typeof wordmark === "string" ? wordmark : wordmark.src
  const imgClass =
    variant === "inline"
      ? "inline h-4 w-auto max-w-[6rem] shrink-0 object-contain object-left align-[-2px]"
      : "h-6 w-auto max-w-[10rem] shrink object-contain object-left"
  const img = <img src={src} alt="" aria-hidden className={imgClass} />
  const name = <span className="sr-only">{school}</span>
  if (variant === "row") {
    return (
      <span className="flex min-w-0 flex-1 items-center">
        {img}
        {name}
      </span>
    )
  }
  return (
    <>
      {img}
      {name}
    </>
  )
}
