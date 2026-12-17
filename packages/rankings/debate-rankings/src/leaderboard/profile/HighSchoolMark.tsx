/**
 * @fileoverview A high school's name as its wordmark followed by the bare
 * two-letter state code ("TX"); a program with no wordmark (or with school
 * logos off in Settings) shows its name, then the code.
 * @module leaderboard/profile/HighSchoolMark
 */

"use client"

import { getHighSchoolWordmark } from "../lib/schoolLogos"
import { useShowSchoolLogos } from "../lib/school-art-settings"
import { SchoolStateCode, splitSchoolState } from "../SchoolStateCode"

/**
 * A high school's wordmark (never a college logo of the same short name)
 * followed by its state code. Without a wordmark the name is printed instead,
 * with the code after it. The name stays in the page as screen-reader text
 * beside a wordmark.
 *
 * @param props.school - The school's name, with its `(ST)` tag when it has one.
 */
export function HighSchoolMark({ school }: { school: string }) {
  const showLogos = useShowSchoolLogos()
  const wordmark = showLogos ? getHighSchoolWordmark(school) : null
  const { name, state } = splitSchoolState(school)
  const code = <SchoolStateCode state={state} />
  if (!wordmark || typeof wordmark === "function") {
    return (
      <>
        <span className="truncate font-medium">{name}</span>
        {code}
      </>
    )
  }
  const src = typeof wordmark === "string" ? wordmark : wordmark.src
  return (
    <>
      <img src={src} alt="" aria-hidden className="h-6 w-auto max-w-[8rem] shrink-0 object-contain object-left" />
      {code}
      <span className="sr-only">{name}</span>
    </>
  )
}
