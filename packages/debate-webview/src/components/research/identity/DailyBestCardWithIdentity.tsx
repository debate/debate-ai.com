"use client"

/**
 * @fileoverview Thin wrapper over `debate-community`'s `DailyBestCardPanel`
 * that prefills each announced day's comment-thread "Your name" field with a
 * signed-in visitor's derived id, via `deriveContributorIdFromSessionIdentity`.
 * The panel itself stays app-agnostic (it takes the derived id as a plain
 * prop); this is the only place that knows about `better-auth`. Mirrors
 * `ProgressUnlocksWithIdentity.tsx`.
 *
 * It also passes the page's `?comment=<id>` param
 * (`DAILY_BEST_CARD_COMMENT_LINK_PARAM`) through as `linkedCommentId`, so a
 * Settings → Manage link lands on that comment.
 */

import { useSearchParams } from "next/navigation"
import { DAILY_BEST_CARD_COMMENT_LINK_PARAM, DailyBestCardPanel } from "@debate-ai/community"
import { deriveContributorIdFromSessionIdentity } from "@debate-ai/research-evidence"
import { useSession } from "../../../lib/hooks/useSession"

export function DailyBestCardWithIdentity() {
  const { user } = useSession()
  const signedInContributorId = deriveContributorIdFromSessionIdentity(user)
  const linkedCommentId = useSearchParams()?.get(DAILY_BEST_CARD_COMMENT_LINK_PARAM) ?? null

  return <DailyBestCardPanel signedInContributorId={signedInContributorId || undefined} linkedCommentId={linkedCommentId} />
}
