"use client"

import { Suspense } from "react"
import { useParams, useSearchParams } from "next/navigation"
import { GroupWatchSessionPage } from "@debate-ai/team-collaboration"
import { ToolPage } from "../../../../components/tools/ToolPageHeader"

/**
 * `/practice/watch/[sessionId]` — the live group lesson player and discussion.
 * `useParams` so a host without Next (the browser extension) can mount it too.
 */
function GroupWatchRoute() {
  const params = useParams<{ sessionId?: string }>()
  const sessionId = typeof params.sessionId === "string" ? params.sessionId : ""
  const search = useSearchParams()
  const code = search.get("code") ?? undefined
  return (
    <ToolPage>
      <GroupWatchSessionPage sessionId={sessionId} joinCode={code} />
    </ToolPage>
  )
}

export default function GroupWatchPage() {
  return (
    <Suspense>
      <GroupWatchRoute />
    </Suspense>
  )
}
