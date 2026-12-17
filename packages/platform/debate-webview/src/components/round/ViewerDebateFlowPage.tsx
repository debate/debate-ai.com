"use client"

import { DebateFlowPage, type DebateFlowPageProps } from "@debate-ai/round"
import { ReasonDocsSidebarPanels } from "@debate-ai/reason-docs/docs/ReasonDocsSidebarPanels"
import { useSession } from "../../lib/hooks/useSession"
import { toolDataExportHref } from "../../lib/tools/tool-data-export"
import { ToolDataDownloadLink } from "../tools/ToolDataDownloadLink"
import { DebatePageLoading } from "./DebatePageLoading"

/** The round workspace's title, used for its download's file name and tooltip. */
const DEBATE_TOOL_LABEL = "Debate FIAT"

/** Everything `/debate` keeps (its synced collections plus saved flows and rounds) in one file. */
const DEBATE_EXPORT_HREF = toolDataExportHref("/debate", DEBATE_TOOL_LABEL)

/**
 * The round workspace with the signed-in user's email and name passed in, so
 * the round sidebar can highlight the speeches they give and the Cameras room
 * can label them with their seat (1A, 2N, 1J…) from the round invite. It also
 * hands the round sidebar its last section: the research cards sidebar's own
 * My Personal Documents tree (`ReasonDocsSidebarPanels` limited to `files`),
 * so the two share one tree, actions, sort and collapse state.
 *
 * `/debate` has no `ToolPageHeader`, so the start screen's header (next to
 * New flow / New round / All rounds) carries its account **Download**
 * (`ToolDataDownloadLink`, shown only while signed in), after any
 * `startScreenActions` the caller passes. An open round or flow gets the same
 * Download in its top bar (`roundActions`, `size="xs"` to match that bar's
 * h-7 controls), after any `roundActions` the caller passes; `DebateFlowPage`
 * shows that slot only while a round or flow is open, so the start screen
 * never has two. `debate-round` never imports this package; it only renders
 * the slots.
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
      startScreenActions={
        <>
          {props.startScreenActions}
          {DEBATE_EXPORT_HREF ? (
            <ToolDataDownloadLink href={DEBATE_EXPORT_HREF} label={DEBATE_TOOL_LABEL} size="sm" />
          ) : null}
        </>
      }
      roundActions={
        <>
          {props.roundActions}
          {DEBATE_EXPORT_HREF ? (
            <ToolDataDownloadLink href={DEBATE_EXPORT_HREF} label={DEBATE_TOOL_LABEL} size="xs" />
          ) : null}
        </>
      }
      viewerEmail={user?.email ?? null}
      viewerName={user?.name ?? null}
    />
  )
}
