"use client";

/**
 * @fileoverview The moderators' report queue: what was reported, by whom and
 * why, a link to the post in place, and resolve / dismiss / reopen.
 *
 * Acting on the post itself (delete it, lock the thread) happens on the
 * thread page through the post's menu, where the moderator can read it in
 * context first; this panel only triages.
 *
 * @module debate-comments/forums/ui/ForumReportsPanel
 */

import { useEffect, useState } from "react";
import { Check, ExternalLink, Loader2, RotateCcw, ShieldCheck, X } from "lucide-react";

import { cn } from "../../cn";
import { fetchForumReports, setForumReportStatus } from "../client";
import { formatAbsoluteTime, formatRelativeTime } from "../format";
import { FORUM_REPORT_REASONS, type ForumReport, type ForumReportStatus } from "../types";

const STATUS_TABS: readonly { id: ForumReportStatus | "all"; label: string }[] = [
  { id: "open", label: "Open" },
  { id: "resolved", label: "Resolved" },
  { id: "dismissed", label: "Dismissed" },
  { id: "all", label: "All" },
];

/** Where a reported post lives: its thread, scrolled to the reply when it is one. */
export function reportedPostHref(report: Pick<ForumReport, "threadId" | "targetType" | "targetId">): string {
  const base = `/practice/forums/${encodeURIComponent(report.threadId)}`;
  return report.targetType === "reply" ? `${base}#reply-${encodeURIComponent(report.targetId)}` : base;
}

function reasonLabel(reason: string): string {
  return FORUM_REPORT_REASONS.find((entry) => entry.id === reason)?.label ?? reason;
}

export function ForumReportsPanel({ className }: { className?: string }) {
  const [status, setStatus] = useState<ForumReportStatus | "all">("open");
  const [reports, setReports] = useState<ForumReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetchForumReports(status)
      .then((response) => {
        if (!cancelled) setReports(response.reports);
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(cause instanceof Error ? cause.message : "Could not load the reports.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [status]);

  async function updateStatus(report: ForumReport, next: ForumReportStatus) {
    setBusyId(report.id);
    setError(null);
    try {
      await setForumReportStatus(report.id, next);
      setReports((current) =>
        status === "all"
          ? current.map((entry) => (entry.id === report.id ? { ...entry, status: next } : entry))
          : current.filter((entry) => entry.id !== report.id),
      );
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : "Could not update the report.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section aria-label="Report queue" className={cn("flex flex-col gap-3", className)}>
      <header className="flex flex-wrap items-center gap-2">
        <ShieldCheck className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
        <h2 className="text-lg font-semibold text-foreground">Report queue</h2>
        <div role="tablist" aria-label="Report status" className="ml-auto flex items-center gap-0.5 rounded-lg bg-muted/60 p-0.5 text-xs">
          {STATUS_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={status === tab.id}
              onClick={() => setStatus(tab.id)}
              className={cn(
                "h-7 rounded-md px-2.5 font-medium transition-colors",
                status === tab.id ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </header>

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}

      {loading ? (
        <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          Loading reports…
        </div>
      ) : reports.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border py-10 text-center text-sm text-muted-foreground">
          {status === "open" ? "Nothing to review. The forum is behaving." : "No reports here."}
        </p>
      ) : (
        <ul className="flex flex-col divide-y divide-border rounded-lg border border-border bg-card">
          {reports.map((report) => (
            <li key={report.id} className="flex flex-col gap-2 p-3 text-sm" data-report-id={report.id}>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                <span className="rounded-full bg-destructive/10 px-2 py-0.5 font-medium text-destructive">
                  {reasonLabel(report.reason)}
                </span>
                <span>
                  {report.targetType === "thread" ? "Thread" : "Reply"} by{" "}
                  <span className="font-medium text-foreground">{report.targetAuthor?.name ?? "a deleted post"}</span>
                </span>
                <span aria-hidden="true">&middot;</span>
                <span>reported by {report.reporter.name}</span>
                <span aria-hidden="true">&middot;</span>
                <time dateTime={new Date(report.createdAt * 1000).toISOString()} title={formatAbsoluteTime(report.createdAt)}>
                  {formatRelativeTime(report.createdAt)}
                </time>
                {status === "all" ? <span className="ml-auto capitalize">{report.status}</span> : null}
              </div>
              <a href={reportedPostHref(report)} className="group inline-flex items-center gap-1 font-medium text-foreground hover:underline">
                {report.threadTitle}
                <ExternalLink className="h-3 w-3 opacity-60" aria-hidden="true" />
              </a>
              {report.excerpt ? (
                <blockquote className="line-clamp-3 border-l-2 border-border pl-3 text-muted-foreground">{report.excerpt}</blockquote>
              ) : (
                <p className="italic text-muted-foreground">The post has been deleted.</p>
              )}
              {report.details ? <p className="text-foreground">&ldquo;{report.details}&rdquo;</p> : null}
              <div className="flex flex-wrap justify-end gap-2">
                {report.status === "open" ? (
                  <>
                    <button
                      type="button"
                      disabled={busyId === report.id}
                      onClick={() => void updateStatus(report, "dismissed")}
                      className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border px-3 text-xs font-medium text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-50"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                      Dismiss
                    </button>
                    <button
                      type="button"
                      disabled={busyId === report.id}
                      onClick={() => void updateStatus(report, "resolved")}
                      className="inline-flex h-8 items-center gap-1.5 rounded-full bg-primary px-3 text-xs font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
                    >
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      Mark resolved
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={busyId === report.id}
                    onClick={() => void updateStatus(report, "open")}
                    className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border px-3 text-xs font-medium text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-50"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    Reopen
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
