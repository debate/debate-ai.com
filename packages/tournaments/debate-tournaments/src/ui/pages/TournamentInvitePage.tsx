"use client";

import { useMemo } from "react";
import { FileText, Mail } from "lucide-react";
import type { TournamentInvite } from "../client";
import { Badge, Card, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, buttonVariants } from "../primitives";
import { Empty, Section, formatDate, useTournaments } from "../shared";
import { SCHEDULE, SCHEDULE_NOTE, ScheduleCalendar } from "../schedule";

/** A tournament's public invitation: dates, events, documents and contacts. */
export function TournamentInvitePage({ invite }: { invite: TournamentInvite }) {
  const { client } = useTournaments();
  const place = [invite.city, invite.state, invite.country].filter(Boolean).join(", ");
  // The published schedule days that fall inside the tournament's own
  // dates; the calendar below shows only those, so an invite whose window
  // covers none of them gets the empty state.
  const scheduleDays = useMemo(() => {
    if (!invite.start || !invite.end) return [];
    const from = invite.start.slice(0, 10);
    const to = invite.end.slice(0, 10);
    return SCHEDULE.filter((day) => day.date >= from && day.date <= to);
  }, [invite.start, invite.end]);
  return (
    <div className="space-y-4">
      <dl className="grid gap-3 text-sm sm:grid-cols-3">
        <Fact label="Dates" value={`${formatDate(invite.start, invite.tz)} – ${formatDate(invite.end, invite.tz)}`} />
        <Fact label="Location" value={place || "—"} />
        <Fact
          label="Tabroom registration"
          value={invite.reg_end ? `Closes ${formatDate(invite.reg_end, invite.tz, true)}` : "—"}
        />
      </dl>
      <p className="text-sm text-muted-foreground">
        Use <span className="font-medium text-foreground">Register</span> above to sign up your interest on Debate AI.
        Official entry still happens on Tabroom when the tournament uses it.
      </p>

      <Section title="Schedule">
        {scheduleDays.length === 0 ? (
          <Empty>No schedule posted yet.</Empty>
        ) : (
          <ScheduleCalendar days={scheduleDays} note={SCHEDULE_NOTE} tz={invite.tz} />
        )}
      </Section>

      <Section title={`Events (${invite.Events.length})`}>
        {invite.Events.length === 0 ? (
          <Empty>No events posted yet.</Empty>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="px-4">Event</TableHead>
                <TableHead className="px-4">Type</TableHead>
                <TableHead className="px-4 text-right">Entries</TableHead>
                <TableHead className="px-4 text-right">Fee</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {invite.Events.map((event) => (
                <TableRow key={event.id}>
                  <TableCell className="px-4">
                    <span className="font-medium">{event.name}</span>{" "}
                    <Badge variant="outline" className="ml-1">
                      {event.abbr}
                    </Badge>
                  </TableCell>
                  <TableCell className="px-4 capitalize">{event.type}</TableCell>
                  <TableCell className="px-4 text-right tabular-nums">{event.metadata?.entryCount ?? "—"}</TableCell>
                  <TableCell className="px-4 text-right tabular-nums">
                    {event.fee != null ? `${event.settings?.currency ?? "$"}${event.fee}` : "—"}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Section>

      <div className="grid gap-4 md:grid-cols-2">
        <Section title="Documents">
          {invite.Files.length === 0 ? (
            <Empty>No documents posted.</Empty>
          ) : (
            <ul className="divide-y text-sm">
              {invite.Files.map((file) => {
                const href = client.fileUrl(invite.id, file);
                const label = file.label || file.filename;
                return (
                  <li key={file.id}>
                    {href ? (
                      <a
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-2 px-4 py-2 transition-colors hover:bg-accent hover:text-accent-foreground"
                      >
                        <FileText className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                        <span className="truncate">{label}</span>
                      </a>
                    ) : (
                      <span className="flex items-center gap-2 px-4 py-2">
                        <FileText className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                        <span className="truncate">{label}</span>
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Section>
        <Section title="Contacts">
          {invite.Contacts.length === 0 ? (
            <Empty>No contacts listed.</Empty>
          ) : (
            <ul className="divide-y text-sm">
              {invite.Contacts.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-2 px-4 py-2">
                  <span>{[c.first, c.last].filter(Boolean).join(" ")}</span>
                  {c.email && (
                    <a href={`mailto:${c.email}`} className={buttonVariants({ variant: "ghost", size: "sm" })}>
                      <Mail aria-hidden />
                      Email
                    </a>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>

      {invite.Webpages.map((page) => (
        <Section key={page.id} id={`page-${page.id}`} title={page.title || "Information"}>
          {/* Tournament-authored HTML is shown as text, never injected as markup. */}
          <p className="whitespace-pre-line p-4 text-sm">{htmlToText(page.content)}</p>
        </Section>
      ))}
    </div>
  );
}

function htmlToText(html: string | null): string {
  return (html ?? "")
    .replace(/<br\s*\/?>|<\/(p|div|li|h[1-6])>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&shy;/gi, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <Card className="p-4">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-1 font-medium">{value}</dd>
    </Card>
  );
}
