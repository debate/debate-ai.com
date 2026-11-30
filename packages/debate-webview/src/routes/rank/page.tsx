import { Suspense } from "react"
import { LeaderboardPanel } from "@debate-ai/rankings/leaderboard"
import { HeadToHeadVideos } from "@debate-ai/videos"
import { ToolPage, ToolPageHeader } from "../../components/tools/ToolPageHeader"

export default function RankPage() {
  return (
    <ToolPage>
      <ToolPageHeader
        href="/rank"
        backHref="/videos"
        backLabel="lectures"
        guide="training-tools"
        description=""
        highlights={[]}
      />
      <Suspense>
        {/* Round videos for the "Who debated whom" graph's pinned cards. */}
        <HeadToHeadVideos>
          <LeaderboardPanel />
        </HeadToHeadVideos>
      </Suspense>
    </ToolPage>
  )
}
