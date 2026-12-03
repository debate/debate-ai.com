import { Suspense } from "react"
import { HeadToHeadVideosProvider, LeaderboardPanel } from "@debate-ai/rankings/leaderboard"
import { HeadToHeadVideos } from "@debate-ai/videos"
import { RecordToolVisit } from "../../components/tools/favorites/RecordToolVisit"

/**
 * Team & School Debate Rankings — intentionally omits the shared tool chrome
 * (back link, Docs, "Training tool" eyebrow, page title) so the leaderboard
 * filters and tables are the first thing on the page.
 */
export default function RankPage() {
  return (
    <div className="min-h-screen bg-background p-3 pb-24 sm:p-6 sm:pb-24">
      <div className="mx-auto flex max-w-7xl flex-col gap-4">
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
