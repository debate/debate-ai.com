/**
 * @fileoverview A school's website link: a Globe icon (with the domain beside
 * it unless `iconOnly`) that opens the school's own site in a new tab. It
 * replaces any use of the school's logo as a "visit website" link; logos
 * stay identity marks beside names.
 * @module leaderboard/SchoolWebsiteLink
 */

"use client"

import { Globe } from "lucide-react"
import { websiteLabel } from "../schools/school-info"
import { cn } from "./ui/lib/utils"
import { Tooltip, TooltipContent, TooltipTrigger } from "./ui/primitives/tooltip"

/**
 * @param props.school - The school's name, for the accessible label.
 * @param props.url - Full `https://` URL; renders nothing when blank.
 * @param props.iconOnly - Draws just the globe (the domain stays in the tooltip and label).
 */
export function SchoolWebsiteLink({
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
  const domain = websiteLabel(url)
  const text = `Visit ${school} website (${domain})`
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <a
          data-school-website
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={text}
          className={cn("inline-flex items-center gap-1 text-foreground underline-offset-4 hover:underline", className)}
        >
          <Globe className="h-3.5 w-3.5" aria-hidden />
          {!iconOnly && domain}
        </a>
      </TooltipTrigger>
      <TooltipContent>{text}</TooltipContent>
    </Tooltip>
  )
}
