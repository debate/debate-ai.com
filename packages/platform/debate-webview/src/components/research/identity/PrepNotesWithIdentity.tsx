"use client"

/**
 * @fileoverview Thin wrapper over `debate-team-collaboration`'s
 * `PrepNotesPanel` that prefills a reply's "Your name" field from this app's
 * real signed-in session, via `deriveContributorIdFromSessionIdentity`. The
 * panel itself stays app-agnostic (it takes the derived id as a plain
 * prop); this is the only place that knows about `better-auth`. Mirrors
 * `PrepRoomWithIdentity.tsx`/`ReviewQueueWithIdentity.tsx`.
 *
 * Also links a round-wide note (sent from the summaries page) back to that
 * round's summary at `/summaries?round=<roundId>`.
 */

import { PrepNotesPanel } from "@debate-ai/team-collaboration"
import { deriveContributorIdFromSessionIdentity } from "@debate-ai/research-evidence"
import { buildFlowSummaryOpenHref } from "@debate-ai/practice-rounds/src/state/flowSummaries"
import { useSession } from "../../../lib/hooks/useSession"

export function PrepNotesWithIdentity() {
  const { user } = useSession()
  const signedInContributorId = deriveContributorIdFromSessionIdentity(user)

  return (
    <PrepNotesPanel
      signedInContributorId={signedInContributorId || undefined}
      roundNoteHref={buildFlowSummaryOpenHref}
    />
  )
}
