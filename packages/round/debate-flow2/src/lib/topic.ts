/**
 * @fileoverview The Public Forum resolution in force today, read from the
 * repo's `debate-topics.json`, so a new round opens on the current topic.
 *
 * @module debate-flow2/lib/topic
 */

import topicsData from "@debate-ai/rankings/data/debate-topics.json"
import type { DebateTopicYear } from "@debate-ai/rankings/src/topics/debate-topics"

const MONTHS = [
  "january", "february", "march", "april", "may", "june",
  "july", "august", "september", "october", "november", "december",
] as const

/** A resolution and a short note on where it came from. */
export interface CurrentTopic {
  text: string
  /** e.g. "NSDA PF · November 2026". */
  source: string
}

/** Season position of a month index (July = 0 … June = 11). */
function seasonPos(monthIndex: number): number {
  return (monthIndex + 6) % 12
}

function monthIndex(label: string | undefined): number {
  const token = label?.trim().toLowerCase().slice(0, 3) ?? ""
  return token ? MONTHS.findIndex((m) => m.startsWith(token)) : -1
}

/**
 * The PF topic for `date`: the season is keyed by the year it ends (a July
 * or later date belongs to next year's entry), and within it the last topic
 * whose start month has arrived. Null when the data has no PF topic for it.
 */
export function currentPfTopic(
  date: Date = new Date(),
  topics: DebateTopicYear[] = (topicsData as { data: DebateTopicYear[] }).data,
): CurrentTopic | null {
  const month = date.getMonth()
  const seasonYear = month >= 6 ? date.getFullYear() + 1 : date.getFullYear()
  const entry = topics.find((t) => Number(t.year) === seasonYear)
  const list = (entry?.pf_topics ?? []).filter((t) => t.topic?.trim())
  if (list.length === 0) return null
  const now = seasonPos(month)
  let chosen = list[0]!
  for (const item of list) {
    const start = monthIndex(item.start_month)
    if (start >= 0 && seasonPos(start) <= now) chosen = item
  }
  const startMonth = chosen.start_month?.trim()
  const startIdx = monthIndex(startMonth)
  // A September start in a season ending 2027 is September 2026.
  const startYear = startIdx >= 6 ? seasonYear - 1 : seasonYear
  return {
    text: chosen.topic.trim(),
    source: startMonth ? `NSDA Public Forum · ${startMonth} ${startYear}` : "NSDA Public Forum",
  }
}
