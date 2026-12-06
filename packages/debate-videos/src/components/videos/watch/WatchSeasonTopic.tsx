/**
 * @fileoverview The topic season on a round's date badge: topic emoji, then
 * the two season years with the publish year's half in large type and the
 * other half small (e.g. 🛡️ **26**-27 or 🛡️ 26-**27**). Hovering (or focusing)
 * shows the resolution the round was debated on.
 *
 * @module components/videos/watch/WatchSeasonTopic
 */

"use client"

import {
  getSeasonTopicItems,
  type TopicItem,
} from "@debate-ai/rankings/src/topics/debate-topics"
import { formatSeasonLabel, seasonYearDigits } from "../../../data/video-rows"
import type { TopicType } from "../../../types/videos"
import { cn } from "../../../ui/lib/utils"
import { Tooltip, TooltipContent, TooltipTrigger } from "../../../ui/primitives/tooltip"
import { DEBATE_STYLE_LABELS } from "../card/videoCardUtils"

/** Prefer the monthly topic whose start month matches the publish month. */
export function pickTopicEmoji(items: TopicItem[], monthShort?: string): string | undefined {
  if (monthShort) {
    const lower = monthShort.toLowerCase()
    const match = items.find(
      (item) => item.emoji && item.month && item.month.toLowerCase().startsWith(lower),
    )
    if (match?.emoji) return match.emoji
  }
  return items.find((item) => item.emoji)?.emoji
}

export function WatchSeasonTopic({
  seasonYear,
  style,
  topics,
  activeYear,
  monthShort,
}: {
  /** The competition season, by the year it ends (2026 for "25-26"). 0 for legacy. */
  seasonYear: number
  /** The round's format (1 HS policy, 2 PF, 3 LD, 4 college policy). */
  style: number | undefined
  /** `debate-topics.json`, once loaded. */
  topics?: TopicType[]
  /** Publish calendar year — the half of the season label drawn large. */
  activeYear?: number
  /** Short month label (`"Nov"`) used to pick an LD/PF topic emoji. */
  monthShort?: string
}) {
  if (!seasonYear) return null
  const label = formatSeasonLabel(seasonYear)
  const items = getSeasonTopicItems(topics, seasonYear, style)
  const emoji = pickTopicEmoji(items, monthShort)
  const { startDigits, endDigits, emphasize } = seasonYearDigits(seasonYear, activeYear)
  const big = "text-sm font-bold leading-none"
  const small = "text-[10px] font-semibold leading-none opacity-75"
  const badge = (
    <span
      className="inline-flex items-center gap-1 text-orange-300 backdrop-blur-md bg-orange-900/80 border border-orange-400/90 px-2 py-1 rounded shadow-lg cursor-default"
      data-testid="watch-season-topic"
      tabIndex={items.length > 0 ? 0 : undefined}
      aria-label={items.length > 0 ? `${label} season topic` : `${label} season`}
    >
      {emoji ? (
        <span className="text-sm leading-none" aria-hidden>
          {emoji}
        </span>
      ) : null}
      <span className="inline-flex items-baseline gap-0.5 tabular-nums">
        <span className={cn(emphasize === "start" ? big : small)}>{startDigits}</span>
        <span className="text-[10px] font-semibold leading-none opacity-60">-</span>
        <span className={cn(emphasize === "end" ? big : small)}>{endDigits}</span>
      </span>
    </span>
  )
  if (items.length === 0) return badge
  const formatLabel = style !== undefined ? DEBATE_STYLE_LABELS[style as keyof typeof DEBATE_STYLE_LABELS] : undefined
  return (
    <Tooltip>
      <TooltipTrigger asChild>{badge}</TooltipTrigger>
      <TooltipContent side="bottom" align="start" className="max-w-sm">
        <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide opacity-80">
          {label} {formatLabel ? `${formatLabel} ` : ""}{items.length > 1 ? "topics" : "topic"}
        </div>
        <ul className="space-y-1.5">
          {items.map((item, index) => (
            <li key={index}>
              {(item.title || item.month) && (
                <div className="font-semibold">
                  {item.emoji ? `${item.emoji} ` : ""}
                  {[item.month, item.title].filter(Boolean).join(": ")}
                </div>
              )}
              <div className="whitespace-pre-line">{item.text}</div>
            </li>
          ))}
        </ul>
      </TooltipContent>
    </Tooltip>
  )
}
