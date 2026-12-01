"use client";

import { useCallback, useEffect, useState } from "react";
import { Badge } from "../../../ui/primitives/badge";
import { Button } from "../../../ui/primitives/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../../ui/primitives/card";

/** What GET /api/admin/emails/digest returns. */
interface DigestStatus {
  enabled: boolean;
  lastSentAt: string | null;
  lastRunAt: string | null;
  lastStatus: string | null;
  lastRecipientCount: number | null;
  nextSendAt: string;
  schedule: { cron: string; intervalDays: number };
  canSend: boolean;
  nothingNew: boolean;
  since: string | null;
  counts: { files: number; videos: number; drills: number };
  preview: { subject: string; html: string; text: string } | null;
}

type View = "html" | "text";

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "Never");

/**
 * The admin Emails section's Digest tab: a preview of the next biweekly digest
 * (the newest files, videos and the practice drills from those videos), when
 * the last one went out and the next is due, a test send to the admin's own
 * address, and the switch that turns scheduled sending on. Sending is off
 * until an admin turns it on here.
 */
export function DigestPanel() {
  const [status, setStatus] = useState<DigestStatus | null>(null);
  const [view, setView] = useState<View>("html");
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState<"toggle" | "test" | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/emails/digest");
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load the digest");
      setStatus(data);
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const toggle = async () => {
    if (!status) return;
    setBusy("toggle");
    setMessage(null);
    try {
      const res = await fetch("/api/admin/emails/digest", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: !status.enabled }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to change the schedule");
      await load();
    } catch (err) {
      setMessage((err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const sendTest = async () => {
    setBusy("test");
    setMessage(null);
    try {
      const res = await fetch("/api/admin/emails/digest", { method: "POST" });
      const data = await res.json();
      setMessage(res.ok ? `Test digest sent to ${data.to}.` : data.error || "Failed to send the test digest.");
    } catch (err) {
      setMessage((err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const counts = status?.counts;
  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            Biweekly digest
            {status && <Badge variant={status.enabled ? "default" : "outline"}>{status.enabled ? "On" : "Off"}</Badge>}
          </CardTitle>
          <CardDescription>
            Every two weeks, members who opted in (Settings → Notifications → Digest) and have a verified address get the
            newest files, videos and the practice drills those videos open up. Nothing is sent while this is off, and a
            digest with nothing new is skipped.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {error && <p className="text-destructive text-sm">{error}</p>}
          {!status ? (
            !error && <p className="text-muted-foreground text-sm">Loading…</p>
          ) : (
            <>
              <dl className="grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
                <dt className="text-muted-foreground">Last sent</dt>
                <dd>
                  {when(status.lastSentAt)}
                  {status.lastRecipientCount !== null && status.lastSentAt ? ` (${status.lastRecipientCount} recipients)` : ""}
                </dd>
                <dt className="text-muted-foreground">Next scheduled send</dt>
                <dd>
                  {status.enabled ? when(status.nextSendAt) : `Paused. It would go out ${when(status.nextSendAt)} once turned on.`}
                </dd>
                <dt className="text-muted-foreground">Last run</dt>
                <dd>
                  {status.lastRunAt ? `${when(status.lastRunAt)}: ${status.lastStatus ?? "no result"}` : "Has not run yet"}
                </dd>
                <dt className="text-muted-foreground">Covers</dt>
                <dd>
                  {status.nothingNew
                    ? "Nothing new since the last send, so the next run would skip."
                    : `${counts?.files ?? 0} files, ${counts?.videos ?? 0} videos, ${counts?.drills ?? 0} drills since ${when(status.since)}`}
                </dd>
              </dl>
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant={status.enabled ? "outline" : "default"} onClick={toggle} disabled={busy !== null}>
                  {status.enabled ? "Turn schedule off" : "Turn schedule on"}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={sendTest}
                  disabled={busy !== null || !status.canSend || status.nothingNew}
                >
                  {busy === "test" ? "Sending…" : "Send test to me"}
                </Button>
              </div>
              {!status.canSend && (
                <p className="text-muted-foreground text-sm">
                  No email provider is configured: set a <code>RESEND_API_KEY</code> secret or bind the Cloudflare{" "}
                  <code>EMAIL</code> service.
                </p>
              )}
              {message && <p className="text-muted-foreground text-sm">{message}</p>}
            </>
          )}
        </CardContent>
      </Card>

      {status && (
        <Card>
          <CardHeader>
            <CardTitle>Preview of the next digest</CardTitle>
            <CardDescription>
              {status.preview ? (
                <>
                  Subject: <span className="text-foreground">{status.preview.subject}</span>
                </>
              ) : (
                "Nothing new to show."
              )}
            </CardDescription>
          </CardHeader>
          {status.preview && (
            <CardContent className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant={view === "html" ? "default" : "outline"} onClick={() => setView("html")}>
                  HTML
                </Button>
                <Button size="sm" variant={view === "text" ? "default" : "outline"} onClick={() => setView("text")}>
                  Plain text
                </Button>
              </div>
              {view === "html" ? (
                <iframe
                  title="Digest preview"
                  srcDoc={status.preview.html}
                  sandbox="allow-popups allow-popups-to-escape-sandbox"
                  className="h-[720px] w-full rounded-md border bg-white"
                />
              ) : (
                <pre className="bg-muted max-h-[720px] overflow-auto rounded-md p-4 text-xs whitespace-pre-wrap">
                  {status.preview.text}
                </pre>
              )}
            </CardContent>
          )}
        </Card>
      )}
    </div>
  );
}
