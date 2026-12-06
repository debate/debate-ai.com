"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { parseRecipientList } from "../../../lib/admin/email-recipients";
import { Badge } from "../../../ui/primitives/badge";
import { Button } from "../../../ui/primitives/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../../ui/primitives/card";
import { Input } from "../../../ui/primitives/input";

/** What GET /api/admin/emails/digest returns. */
interface DigestRecipient {
  email: string;
  name: string | null;
}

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
  counts: { files: number; videos: number; rounds: number; drills: number };
  preview: { subject: string; html: string; text: string } | null;
  recipients: DigestRecipient[];
}

type View = "html" | "text";

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "Never");

/**
 * The admin Emails section's Digest tab: a preview of the next weekly digest
 * (the newest files, lecture videos, round videos and the practice drills from
 * those videos), when the last one went out and the next is due, checkbox
 * recipient controls plus extra addresses, a send to the selected list, and
 * the switch that turns scheduled sending on. Sending is off until an admin
 * turns it on here.
 */
export function DigestPanel() {
  const [status, setStatus] = useState<DigestStatus | null>(null);
  const [view, setView] = useState<View>("html");
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState<"toggle" | "send" | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [extraEmails, setExtraEmails] = useState<string[]>([]);
  const [extraInput, setExtraInput] = useState("");
  const [extraError, setExtraError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/emails/digest");
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load the digest");
      const recipients = Array.isArray(data.recipients) ? (data.recipients as DigestRecipient[]) : [];
      setStatus({ ...data, recipients });
      setSelected(new Set(recipients.map((recipient) => recipient.email.toLowerCase())));
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const optedInEmails = useMemo(
    () => (status?.recipients ?? []).map((recipient) => recipient.email.toLowerCase()),
    [status?.recipients],
  );

  const customExtras = useMemo(
    () => extraEmails.filter((email) => !optedInEmails.includes(email)),
    [extraEmails, optedInEmails],
  );

  const selectedRecipients = useMemo(() => {
    const fromUsers = (status?.recipients ?? [])
      .map((recipient) => recipient.email)
      .filter((email) => selected.has(email.toLowerCase()));
    const extras = customExtras.filter((email) => selected.has(email));
    return parseRecipientList([...fromUsers, ...extras]).valid;
  }, [status?.recipients, selected, customExtras]);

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

  const sendSelected = async () => {
    if (selectedRecipients.length === 0) {
      setMessage("Select at least one recipient.");
      return;
    }
    const noun = selectedRecipients.length === 1 ? "address" : "addresses";
    if (!window.confirm(`Send the weekly digest to ${selectedRecipients.length} ${noun}?`)) return;
    setBusy("send");
    setMessage(null);
    try {
      const res = await fetch("/api/admin/emails/digest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ recipients: selectedRecipients }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage(data.error || "Failed to send the digest.");
        return;
      }
      const to = Array.isArray(data.to) ? data.to : [data.to].filter(Boolean);
      const failed = typeof data.failed === "number" ? data.failed : 0;
      setMessage(
        failed > 0
          ? `Digest sent to ${data.sent ?? to.length} of ${to.length} recipients (${failed} failed).`
          : `Digest sent to ${to.length} ${to.length === 1 ? "recipient" : "recipients"}.`,
      );
    } catch (err) {
      setMessage((err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const setAllSelected = (on: boolean) => {
    if (!status) return;
    if (!on) {
      setSelected(new Set());
      return;
    }
    setSelected(new Set([...optedInEmails, ...customExtras]));
  };

  const toggleEmail = (email: string) => {
    const key = email.toLowerCase();
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const addExtraEmail = () => {
    const parsed = parseRecipientList(extraInput);
    if (parsed.invalid.length > 0 || parsed.valid.length === 0) {
      setExtraError(
        parsed.invalid.length > 0
          ? `Not email addresses: ${parsed.invalid.slice(0, 5).join(", ")}`
          : "Enter a valid email address.",
      );
      return;
    }
    setExtraEmails((prev) => {
      const seen = new Set(prev);
      const next = [...prev];
      for (const email of parsed.valid) {
        if (seen.has(email) || optedInEmails.includes(email)) continue;
        seen.add(email);
        next.push(email);
      }
      return next;
    });
    setSelected((prev) => {
      const next = new Set(prev);
      for (const email of parsed.valid) next.add(email);
      return next;
    });
    setExtraInput("");
    setExtraError(null);
  };

  const removeExtraEmail = (email: string) => {
    setExtraEmails((prev) => prev.filter((entry) => entry !== email));
    setSelected((prev) => {
      const next = new Set(prev);
      next.delete(email);
      return next;
    });
  };

  const counts = status?.counts;
  const allSelectableCount = optedInEmails.length + customExtras.length;

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            Weekly digest
            {status && <Badge variant={status.enabled ? "default" : "outline"}>{status.enabled ? "On" : "Off"}</Badge>}
          </CardTitle>
          <CardDescription>
            Every week, members who opted in (Settings → Notifications → Digest) and have a verified address get the
            newest files, lecture videos, round videos and the practice drills those videos open up. Nothing is sent
            while this is off, and a digest with nothing new is skipped. Subjects look like{" "}
            <span className="text-foreground">What&apos;s new on Debate AI: …</span>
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
                    : `${counts?.files ?? 0} files, ${counts?.videos ?? 0} videos, ${counts?.rounds ?? 0} rounds, ${counts?.drills ?? 0} drills since ${when(status.since)}`}
                </dd>
              </dl>
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant={status.enabled ? "outline" : "default"} onClick={toggle} disabled={busy !== null}>
                  {status.enabled ? "Turn schedule off" : "Turn schedule on"}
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
            <CardTitle>Recipients</CardTitle>
            <CardDescription>
              Choose who gets this send. Opted-in members are listed below; add any extra addresses for a one-off send.
              The weekly schedule still goes to every opted-in member when it runs.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="outline" onClick={() => setAllSelected(true)} disabled={allSelectableCount === 0}>
                Select all
              </Button>
              <Button size="sm" variant="outline" onClick={() => setAllSelected(false)} disabled={selected.size === 0}>
                Clear
              </Button>
              <span className="text-muted-foreground text-sm">
                {selectedRecipients.length} selected
                {status.recipients.length > 0 ? ` · ${status.recipients.length} opted in` : ""}
              </span>
            </div>

            {status.recipients.length === 0 && customExtras.length === 0 ? (
              <p className="text-muted-foreground text-sm">No opted-in members yet. Add an email address below to send a test.</p>
            ) : (
              <ul className="border-border max-h-64 overflow-y-auto rounded-md border">
                {status.recipients.map((recipient) => {
                  const key = recipient.email.toLowerCase();
                  const checked = selected.has(key);
                  return (
                    <li key={key} className="border-border flex items-center gap-3 border-b px-3 py-2 text-sm last:border-b-0">
                      <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
                        <input type="checkbox" checked={checked} onChange={() => toggleEmail(recipient.email)} />
                        <span className="min-w-0 truncate">
                          {recipient.name ? <span className="font-medium">{recipient.name}</span> : null}
                          {recipient.name ? <span className="text-muted-foreground"> · </span> : null}
                          <span className={recipient.name ? "text-muted-foreground" : undefined}>{recipient.email}</span>
                        </span>
                      </label>
                    </li>
                  );
                })}
                {customExtras.map((email) => (
                  <li key={email} className="border-border flex items-center gap-3 border-b px-3 py-2 text-sm last:border-b-0">
                    <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
                      <input type="checkbox" checked={selected.has(email)} onChange={() => toggleEmail(email)} />
                      <span className="min-w-0 truncate">
                        {email}
                        <span className="text-muted-foreground"> · added</span>
                      </span>
                    </label>
                    <Button size="sm" variant="ghost" onClick={() => removeExtraEmail(email)}>
                      Remove
                    </Button>
                  </li>
                ))}
              </ul>
            )}

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <Input
                value={extraInput}
                onChange={(event) => {
                  setExtraInput(event.target.value);
                  setExtraError(null);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    addExtraEmail();
                  }
                }}
                placeholder="Add another email…"
                aria-label="Add email address"
                className="sm:max-w-sm"
              />
              <Button size="sm" variant="outline" onClick={addExtraEmail} disabled={!extraInput.trim()}>
                Add
              </Button>
            </div>
            {extraError && <p className="text-destructive text-sm">{extraError}</p>}

            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                onClick={sendSelected}
                disabled={busy !== null || !status.canSend || status.nothingNew || selectedRecipients.length === 0}
              >
                {busy === "send"
                  ? "Sending…"
                  : `Send digest to ${selectedRecipients.length} ${selectedRecipients.length === 1 ? "recipient" : "recipients"}`}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {status && (
        <Card>
          <CardHeader>
            <CardTitle>Preview of the next digest</CardTitle>
            <CardDescription>
              {status.preview ? "Rendered HTML and plain-text body as recipients would see it." : "Nothing new to show."}
            </CardDescription>
          </CardHeader>
          {status.preview && (
            <CardContent className="flex flex-col gap-4">
              <div className="bg-muted/40 rounded-md border px-3 py-2 text-sm">
                <div className="text-muted-foreground text-xs uppercase tracking-wide">Subject</div>
                <div className="text-foreground mt-1 break-words font-medium">{status.preview.subject}</div>
              </div>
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
