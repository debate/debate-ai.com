/**
 * @fileoverview Info control for greatest-legends list headers. The listing
 * keeps a short visible label for navigation; the full title and scoring
 * description live in a Lucide CircleHelp tooltip (same pattern as the NDT
 * MACD formula tip).
 * @module leaderboard/LegendsListInfo
 */

"use client"

import type { ReactNode } from "react"
import { CircleHelp } from "lucide-react"
import { Tooltip, TooltipContent, TooltipTrigger } from "./ui/primitives/tooltip"

/**
 * @param props.title - Full section title shown inside the tooltip.
 * @param props.description - Scoring / scope blurb under the title in the tooltip.
 * @param props.label - Accessible name for the help button (defaults to `About ${title}`).
 */
export function LegendsListInfo({
  title,
  description,
  label,
}: {
  title: string
  description: ReactNode
  label?: string
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          className="inline-flex size-4 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label={label ?? `About ${title}`}
        >
          <CircleHelp className="size-3.5" aria-hidden />
        </button>
      </TooltipTrigger>
      <TooltipContent side="bottom" align="start" className="max-w-sm space-y-1.5 p-3 text-left text-xs font-normal normal-case tracking-normal">
        <p className="font-semibold text-balance">{title}</p>
        <div className="space-y-1 text-balance opacity-90">{description}</div>
      </TooltipContent>
    </Tooltip>
  )
}
