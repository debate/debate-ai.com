import { Suspense } from "react"
import { HeadToHeadVideosProvider, LeaderboardPanel } from "@debate-ai/rankings/leaderboard"
import { HeadToHeadVideos } from "@debate-ai/videos"
import { RecordToolVisit } from "../../components/tools/favorites/RecordToolVisit"

/**
 * Team & School Debate Rankings — intentionally omits the shared tool chrome
 * (back link, Docs, "Training tool" eyebrow, page title) so the leaderboard
 * filters and tables are the first thing on the page. The page is locked to
 * the viewport height so the filter bar stays put while the rankings scroll.
 */
export default function RankPage() {
  return (
    <div className="flex h-dvh min-h-0 flex-col bg-background p-3 pb-24 sm:p-6 sm:pb-24">
      <div className="mx-auto flex min-h-0 w-full max-w-7xl flex-1 flex-col gap-4">
        <RecordToolVisit href="/rank" />
        <Suspense>
          <HeadToHeadVideosProvider component={HeadToHeadVideos}>
            <LeaderboardPanel />
          </HeadToHeadVideosProvider>
        </Suspense>
      </div>
    </div>
  )
}
