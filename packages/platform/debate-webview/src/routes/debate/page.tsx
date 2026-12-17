import { Suspense } from "react"
import { DebatePageLoading } from "../../components/round/DebatePageLoading"
import { ViewerDebateFlowPage } from "../../components/round/ViewerDebateFlowPage"

export default function Home() {
  return (
    <Suspense fallback={<DebatePageLoading />}>
      <ViewerDebateFlowPage />
    </Suspense>
  )
}
