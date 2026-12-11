import { NextResponse, type NextRequest } from "next/server";
import { getVideoMeta, getVideoSuggestions } from "@/lib/videos/video-repository";
import type { VideoQueryParams } from "@debate-ai/videos/src/data/video-query";
import type { DebateHistory } from "@debate-ai/rankings/leaderboard";
import { getCorpusDBFromContext } from "@/lib/database/context";
import { readDebateChampions, readDebateTopicYears } from "@/lib/rankings/rankings-catalog-store";

/**
 * Page-level video metadata: library counts for the quick-link cards, the
 * lecture-category cards, and the season topic/champion tables the grid and
 * the rankings leaderboard render.
 *
 * This is the small, fetch-once companion to the paginated `/api/videos`
 * feed — everything here is bounded in size and does not grow with the number
 * of videos. Topics and champions come from D1 (seeded rankings catalog).
 */
function getDebateHistory(
  topics: readonly Record<string, unknown>[],
  champions: readonly Record<string, unknown>[],
): DebateHistory {
  const history: DebateHistory = {};
  for (const entry of topics) {
    const { year, ...rest } = entry;
    history[String(year)] = { ...history[String(year)], ...rest };
  }
  for (const entry of champions) {
    const { year, ...rest } = entry;
    history[String(year)] = { ...history[String(year)], ...rest };
  }
  return history;
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const style = Number.parseInt(searchParams.get("style") ?? "", 10);
    const source = searchParams.get("source");
    const suggestionScope: VideoQueryParams = {
      source: source === "round" || source === "lecture" ? source : "all",
      lecturesOnly: searchParams.get("lecturesOnly") === "1",
      topPicksOnly: searchParams.get("topPicks") === "1",
      categoryKey: searchParams.get("category") || null,
      style: Number.isFinite(style) ? style : null,
      year: searchParams.get("year"),
    };
    const db = await getCorpusDBFromContext();
    const [meta, suggestions, topics, champions] = await Promise.all([
      getVideoMeta(),
      getVideoSuggestions(suggestionScope),
      readDebateTopicYears(db, "modern"),
      readDebateChampions(db),
    ]);
    const topicRows = topics ?? [];
    const championRows = champions ?? [];
    return NextResponse.json({
      ...meta,
      suggestions,
      topics: topicRows,
      champions: championRows,
      history: getDebateHistory(topicRows, championRows),
    });
  } catch (error) {
    console.error("Failed to load video metadata", error);
    return NextResponse.json({ error: "Failed to load video metadata" }, { status: 500 });
  }
}
