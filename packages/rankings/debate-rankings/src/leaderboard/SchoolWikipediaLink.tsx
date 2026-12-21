/**
 * @fileoverview A school's Wikipedia link: an icon plus a link that opens the
 * school's Wikipedia search page so clicking takes you to its article.
 *
 * @module leaderboard/SchoolWikipediaLink
 */

"use client"

import { BookOpen } from "lucide-react"
import { Tooltip, TooltipContent, TooltipTrigger } from "./ui/primitives/tooltip"
import { cn } from "./ui/lib/utils"

/**
 * @param props.school - The school's name, for the accessible label.
 * @param props.url - Full URL to the Wikipedia search page; renders nothing when blank.
 * @param props.iconOnly - Draws just the icon (the domain stays in the tooltip and label).
 */
export function SchoolWikipediaLink({
  school,
  url,
  iconOnly,
  className,
}: {
  school: string
  url: string | null | undefined
  iconOnly?: boolean
  className?: string
}) {
  if (!url) return null
  const domain = "en.wikipedia.org"
  const text = `Explore Wikipedia for ${school} (${domain})`
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <a
          data-school-wikipedia
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={text}
          className={cn("inline-flex items-center gap-1 text-foreground underline-offset-4 hover:underline", className)}
        >
          <BookOpen className="h-3.5 w-3.5" aria-hidden />
          {!iconOnly && domain}
        </a>
      </TooltipTrigger>
      <TooltipContent>{text}</TooltipContent>
    </Tooltip>
  )
}
