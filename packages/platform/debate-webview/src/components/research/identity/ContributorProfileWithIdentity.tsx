"use client"

/**
 * @fileoverview Thin wrapper over `debate-community`'s
 * `ContributorProfilePanel` that highlights when the profile being viewed is
 * the signed-in visitor's own, via `deriveContributorIdFromSessionIdentity`.
 * The panel itself stays app-agnostic (it takes the derived id as a plain
 * prop); this is the only place that knows about `better-auth`. Mirrors
 * `ContributionLeaderboardWithIdentity.tsx`.
 *
 * It also passes the page's `?award=` param (`JUDGE_AWARD_LINK_PARAM`, the
 * link Settings → Saved data → Manage puts on a judge award) through as
 * `linkedAwardId`, so that award is outlined and scrolled to. The route
 * wraps this in `<Suspense>` for `useSearchParams`.
 */

import { useSearchParams } from "next/navigation"
import { ContributorProfilePanel, JUDGE_AWARD_LINK_PARAM } from "@debate-ai/community"
import { deriveContributorIdFromSessionIdentity } from "@debate-ai/research-evidence"
import { useSession } from "../../../lib/hooks/useSession"

export function ContributorProfileWithIdentity({ contributorId }: { contributorId: string }) {
  const { user } = useSession()
  const signedInContributorId = deriveContributorIdFromSessionIdentity(user)
  const linkedAwardId = useSearchParams()?.get(JUDGE_AWARD_LINK_PARAM) ?? null

  return (
    <ContributorProfilePanel
      contributorId={contributorId}
      signedInContributorId={signedInContributorId || undefined}
      linkedAwardId={linkedAwardId}
    />
  )
}
