"use client"

import { DebateFlowPage, type DebateFlowPageProps } from "@debate-ai/round"
import { ReasonDocsSidebarPanels } from "@debate-ai/reason-docs/docs/ReasonDocsSidebarPanels"
import { useSession } from "../../lib/hooks/useSession"
import { DebatePageLoading } from "./DebatePageLoading"

/**
 * The round workspace with the signed-in user's email and name passed in, so
 * the round sidebar can highlight the speeches they give and the Cameras room
 * can label them with their seat (1A, 2N, 1J…) from the round invite. It also
 * hands the round sidebar its last section: the research cards sidebar's own
 * My Personal Documents tree (`ReasonDocsSidebarPanels` limited to `files`),
 * so the two share one tree, actions, sort and collapse state.
 *
 * Passes {@link DebatePageLoading} as the hydrate fallback so `/debate`
 * shows a centered random loader until stored flows are ready.
 */
export function ViewerDebateFlowPage(props: Omit<DebateFlowPageProps, "viewerEmail" | "viewerName">) {
  const { user } = useSession()
  return (
    <DebateFlowPage
      personalFilesPanel={<ReasonDocsSidebarPanels sections={["files"]} />}
      loadingFallback={<DebatePageLoading />}
      {...props}
      viewerEmail={user?.email ?? null}
      viewerName={user?.name ?? null}
    />
  )
}
