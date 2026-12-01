import { NextRequest, NextResponse } from "next/server"
import { getDBFromContext } from "@/lib/database/context"
import { withRouteErrors } from "@/lib/api/route-errors"
import { getAdminEmails, getStaffAccess } from "@/lib/auth/admin"
import { getForumAccess } from "@/lib/forums/access"
import { ensureForumTables } from "@/lib/forums/ensure-tables"
import { notifyForumModerators } from "@/lib/forums/notify"
import { checkForumRateLimit } from "@/lib/forums/rate-limit"
import { fileForumReport, listForumReports, reportReasonLabel, setForumReportStatus } from "@/lib/forums/reports"
import { parseReactionTarget, parseReport } from "@debate-ai/comments/forums/validation"
import type { ForumReportStatus } from "@debate-ai/comments/forums/types"

/**
 * Reports of forum posts.
 *
 * POST { targetType: "thread" | "reply", targetId, reason, details? } — files
 *   a report and notifies the moderators. Account-only, rate limited; a second
 *   report of the same post by the same member answers `duplicate: true`.
 * GET ?status=open|resolved|dismissed|all — the moderators' queue (403 for
 *   everyone else: a report names who filed it).
 * PATCH { id, status } — marks a report resolved, dismissed or open again.
 *   Moderators only.
 */

const STATUSES: readonly ForumReportStatus[] = ["open", "resolved", "dismissed"]

export const POST = withRouteErrors(
  "POST /api/forums/reports",
  async (req: NextRequest) => {
    const { userId, canModerate } = await getForumAccess()
    if (!userId) {
      return NextResponse.json({ error: "Sign in to report posts." }, { status: 401 })
    }

    let payload: unknown
    try {
      payload = await req.json()
    } catch {
      return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 })
    }
    const raw = (payload ?? {}) as Record<string, unknown>
    const targetType = parseReactionTarget(raw.targetType)
    if (!targetType.ok) {
      return NextResponse.json({ error: "Reports go on a thread or a reply." }, { status: 400 })
    }
    if (typeof raw.targetId !== "string" || raw.targetId.length === 0 || raw.targetId.length > 64) {
      return NextResponse.json({ error: "Say which post you are reporting." }, { status: 400 })
    }
    const report = parseReport(raw)
    if (!report.ok) {
      return NextResponse.json({ error: report.error }, { status: 400 })
    }

    const db = await getDBFromContext()
    await ensureForumTables(db)
    const allowed = await checkForumRateLimit(db, { userId, kind: "report", canModerate })
    if (!allowed.ok) {
      return NextResponse.json({ error: allowed.error }, { status: allowed.status })
    }

    const result = await fileForumReport(db, {
      targetType: targetType.value,
      targetId: raw.targetId,
      reason: report.value.reason,
      details: report.value.details,
      reporterId: userId,
    })
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status })
    }

    if (!result.value.duplicate) {
      await notifyForumModerators(db, getAdminEmails(), {
        title: "Forum post reported",
        body: `${reportReasonLabel(report.value.reason)} — in “${result.value.threadTitle}”. Review it in the Forums report queue.`,
        link: "/news?section=forums&view=reports",
      })
    }

    return NextResponse.json(
      { id: result.value.id, duplicate: result.value.duplicate },
      { status: result.value.duplicate ? 200 : 201 },
    )
  },
)

export const GET = withRouteErrors(
  "GET /api/forums/reports",
  async (req: NextRequest) => {
    const { canEditContent } = await getStaffAccess()
    if (!canEditContent) {
      return NextResponse.json({ error: "Only moderators can read reports." }, { status: 403 })
    }
    const requested = req.nextUrl.searchParams.get("status") ?? "open"
    const status = requested === "all" || STATUSES.includes(requested as ForumReportStatus) ? requested : "open"

    const db = await getDBFromContext()
    await ensureForumTables(db)
    const reports = await listForumReports(db, { status: status as ForumReportStatus | "all" })
    return NextResponse.json({ reports })
  },
)

export const PATCH = withRouteErrors(
  "PATCH /api/forums/reports",
  async (req: NextRequest) => {
    const { canEditContent, email } = await getStaffAccess()
    if (!canEditContent) {
      return NextResponse.json({ error: "Only moderators can resolve reports." }, { status: 403 })
    }

    let payload: unknown
    try {
      payload = await req.json()
    } catch {
      return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 })
    }
    const raw = (payload ?? {}) as Record<string, unknown>
    if (typeof raw.id !== "string" || raw.id.length === 0) {
      return NextResponse.json({ error: "Say which report." }, { status: 400 })
    }
    if (!STATUSES.includes(raw.status as ForumReportStatus)) {
      return NextResponse.json({ error: "status must be open, resolved or dismissed." }, { status: 400 })
    }

    const db = await getDBFromContext()
    await ensureForumTables(db)
    const result = await setForumReportStatus(db, {
      id: raw.id,
      status: raw.status as ForumReportStatus,
      resolvedBy: email ?? "moderator",
    })
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status })
    }
    return NextResponse.json(result.value)
  },
)
