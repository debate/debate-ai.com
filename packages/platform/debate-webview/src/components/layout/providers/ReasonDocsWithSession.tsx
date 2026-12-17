"use client"

/**
 * @fileoverview Mounts the REASON docs provider with the app's live session.
 * `@debate-ai/reason-docs` never imports the auth client, so the shell reads
 * it here and hands it down through {@link ReasonSessionProvider}, along with
 * the Reason Editor's account download link (`toolDataExportHref`): the editor
 * has no `ToolPageHeader`, so its files header shows that Download instead.
 */

import { useMemo, type ReactNode } from "react"
import { ReasonDocsProvider } from "@debate-ai/reason-docs/docs/ReasonDocsProvider"
import { ReasonSessionProvider } from "@debate-ai/reason-docs/session"
import { useSession } from "../../../lib/hooks/useSession"
import { toolDataExportHref } from "../../../lib/tools/tool-data-export"

/** Everything the Reason Editor keeps (synced collections, documents, quick cards, flashcards) in one file. */
const REASON_EDITOR_EXPORT_HREF = toolDataExportHref("/reason-editor", "Reason Editor")

export function ReasonDocsWithSession({ children }: { children: ReactNode }) {
  const { user, isAuthenticated, isLoading } = useSession()
  const session = useMemo(
    () => ({ isAuthenticated, isLoading, user, accountExportHref: REASON_EDITOR_EXPORT_HREF }),
    [isAuthenticated, isLoading, user],
  )
  return (
    <ReasonSessionProvider session={session}>
      <ReasonDocsProvider>{children}</ReasonDocsProvider>
    </ReasonSessionProvider>
  )
}
