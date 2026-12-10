import { NextResponse } from "next/server"
import type { DebateHistory } from "@debate-ai/rankings/leaderboard"
import { getDBFromContext } from "@/lib/database/context"
import { readDebateChampions, readDebateTopicYears } from "@/lib/rankings/rankings-catalog-store"

function buildDebateHistory(
  topics: readonly Record<string, unknown>[],
  champions: readonly Record<string, unknown>[],
): DebateHistory {
  const history: DebateHistory = {}
  for (const entry of topics) {
    const { year, ...rest } = entry
    history[String(year)] = { ...history[String(year)], ...rest }
  }
  for (const entry of champions) {
    const { year, ...rest } = entry
    history[String(year)] = { ...history[String(year)], ...rest }
  }
  return history
}

export async function GET() {
  try {
    const db = await getDBFromContext()
    const [topics, champions] = await Promise.all([
      readDebateTopicYears(db, "modern"),
      readDebateChampions(db),
    ])
    return NextResponse.json(buildDebateHistory(topics ?? [], champions ?? []))
  } catch (error) {
    console.error("[history]", error instanceof Error ? error.message : String(error))
    return NextResponse.json({ error: "database unavailable" }, { status: 503 })
  }
}
