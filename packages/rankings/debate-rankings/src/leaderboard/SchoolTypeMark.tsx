/**
 * @fileoverview The public / private indicator drawn beside a school's logo
 * or name: a landmark in blue for a public school, a lock in amber for a
 * private one, each with a tooltip ("Public school", "Private college").
 * Colors have light and dark variants. A school whose type is unknown gets
 * nothing, never a guess.
 * @module leaderboard/SchoolTypeMark
 */

"use client"

import { Landmark, Lock } from "lucide-react"
import { schoolType } from "../schools/school-info"
import { cn } from "./ui/lib/utils"
import { Tooltip, TooltipContent, TooltipTrigger } from "./ui/primitives/tooltip"

export type SchoolType = "Public" | "Private"

/** Icon color per type, readable on light and dark surfaces (and on the white team pill). */
export const SCHOOL_TYPE_COLOR: Record<SchoolType, string> = {
  Public: "text-sky-600 dark:text-sky-400",
  Private: "text-amber-600 dark:text-amber-400",
}

/** The same colors for the team pill, whose surface stays light in dark mode. */
export const SCHOOL_TYPE_COLOR_ON_LIGHT: Record<SchoolType, string> = {
  Public: "text-sky-600",
  Private: "text-amber-600",
}

/** `"Public school"`, or `"Public college"` for a college. */
export function schoolTypeLabel(type: SchoolType, college?: boolean): string {
  return `${type} ${college ? "college" : "school"}`
}

/** Whether a name reads as a college ("Boston University"), for wording only. */
export function looksLikeCollege(school: string): boolean {
  return /\b(university|college)\b/i.test(school) && !/\bcollege\s+prep/i.test(school)
}

/**
 * The indicator for a known type, with its tooltip.
 *
 * @param props.type - Public or private.
 * @param props.college - Words the tooltip for a college rather than a school.
 * @param props.label - Prints the type beside the icon (the profile header).
 * @param props.onLight - Uses the colors for a surface that stays light in dark mode.
 * @param props.focusable - Makes the icon a tab stop so keyboard users reach the tooltip; leave off in long lists.
 */
export function SchoolTypeBadge({
  type,
  college,
  label,
  focusable,
  onLight,
  className,
}: {
  type: SchoolType
  college?: boolean
  label?: boolean
  focusable?: boolean
  onLight?: boolean
  className?: string
}) {
  const text = schoolTypeLabel(type, college)
  const Icon = type === "Public" ? Landmark : Lock
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          data-school-type-mark={type.toLowerCase()}
          role="img"
          aria-label={text}
          tabIndex={focusable ? 0 : undefined}
          className={cn("inline-flex shrink-0 items-center gap-1 align-middle", (onLight ? SCHOOL_TYPE_COLOR_ON_LIGHT : SCHOOL_TYPE_COLOR)[type], className)}
        >
          <Icon className="h-3.5 w-3.5" aria-hidden />
          {label && <span className="text-muted-foreground">{type}</span>}
        </span>
      </TooltipTrigger>
      <TooltipContent>{text}</TooltipContent>
    </Tooltip>
  )
}

/**
 * The indicator for a school by name; nothing when its type isn't known.
 *
 * @param props.school - The school as the rankings spell it.
 * @param props.college - Overrides the name-based guess at college wording.
 */
export function SchoolTypeMark({
  school,
  college,
  onLight,
  className,
}: {
  school: string | null | undefined
  college?: boolean
  onLight?: boolean
  className?: string
}) {
  const type = schoolType(school)
  if (!school || !type) return null
  return <SchoolTypeBadge type={type} college={college ?? looksLikeCollege(school)} onLight={onLight} className={className} />
}
