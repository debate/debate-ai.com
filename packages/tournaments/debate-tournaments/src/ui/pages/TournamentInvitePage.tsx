"use client";

import { useEffect, useMemo, useState } from "react";
import { Download, ExternalLink, FileText, Mail } from "lucide-react";
import type { TournamentInvite } from "../client";
import { Card, buttonVariants } from "../primitives";
import { Empty, Section, formatDate, useTournaments } from "../shared";
import { SCHEDULE, SCHEDULE_NOTE, ScheduleCalendar } from "../schedule";
import {
  isTabroomUrl,
  sidebarFromInvite,
  type SidebarDeadline,
  type SidebarLink,
  type TournamentSidebar,
} from "../../sidebar";

/** Deadlines the Dates and Tabroom registration cards already cover. */
const COVERED_DEADLINES = new Set(["Tournament Dates", "Registration Closes"]);

/**
 * Builds the uploads list used by the Documents section.
 * Returns an array of `{key, kind, label, href, download}` entries.
 */
function summaryUploads(
  invite: TournamentInvite,
  sidebar: TournamentSidebar,
  fileUrl: (file: TournamentInvite["Files"][number]) => string | null,
  pageHref: (page: TournamentInvite["Webpages"][number]) => string,
): Array<{ key: string; kind: "Upload" | "Page"; label: string; href: string | null; download?: boolean }> {
  const items: Array<{ key: string; kind: "Upload" | "Page"; label: string; href: string | null; download?: boolean }> = [];
  const seen = new Set<string>();
  const scraped = sidebar.groups.find((g) => g.title === "Pages & Uploads")?.links ?? [];
  for (const link of scraped) {
    if (isTabroomUrl(link.href)) continue;
    const key = link.href + link.label;
    if (seen.has(key) || seen.has(link.href)) continue;
    seen.add(key);
    seen.add(link.href);
    items.push({
      key,
      kind: link.download || /\.(pdf|docx?|xlsx?|zip)$/i.test(link.href) ? "Upload" : "Page",
      label: link.label,
      href: link.href,
      download: link.download,
    });
  }
  for (const file of invite.Files ?? []) {
    const href = fileUrl(file);
    const label = file.label || file.filename || "Document";
    const key = href ? href + label : `file-${file.id}`;
    if (href && (seen.has(href) || seen.has(key))) continue;
    if (!href && items.some((item) => item.label === label && item.href == null)) continue;
    if (href) seen.add(href);
    items.push({ key, kind: "Upload", label, href, download: Boolean(href) });
  }
  for (const page of invite.Webpages ?? []) {
    if (!page.title || page.special === "main") continue;
    const href = pageHref(page);
    if (seen.has(href)) continue;
    seen.add(href);
    items.push({ key: href, kind: "Page", label: page.title, href });
  }
  return items;
}

/**
 * Builds the deadlines list from the sidebar, skipping dates that are already shown higher up.
 */
function extraDeadlines(deadlines: SidebarDeadline[], invite: TournamentInvite): SidebarDeadline[] {
  const extra: SidebarDeadline[] = [];
  const seen = new Set<string>();
  for (const d of deadlines) {
    if (COVERED_DEADLINES.has(d.label)) continue;
    if (d.label === "Registration Opens" && invite.reg_start) continue;
    if (seen.has(d.value)) continue;
    seen.add(d.value);
    extra.push(d);
  }
  return extra;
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

/**
 * A compact card showing a fact like "Dates", "Location", etc.
 */
function Fact({ label, value, title }: { label: string; value: string; title?: string }) {
  return (
    <Card className="min-w-0 p-2" title={title}>
      <dt className="text-[11px] leading-tight text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 break-words text-sm font-medium leading-snug">{value}</dd>
    </Card>
  );
}

/**
 * A link fact inside a card: external links get an `<a>` tag, mailto links get a
 * mail icon, everything else gets a `<Link>` element.
 */
function LinkFact({
  label,
  link,
  Link,
}: {
  label: string;
  link: SidebarLink;
  Link: ReturnType<typeof useTournaments>;
}) {
  const external = /^(https?:|mailto:)/.test(link.href);
  const className = "mt-0.5 flex min-w-0 items-start gap-1 break-words text-sm font-medium leading-snug hover:underline";
  const body = (
    <>
      <span className="min-w-0 flex-1 break-words">{link.label}</span>
      {link.download ? (
        <Download className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
      ) : external && !link.href.startsWith("mailto:") ? (
        <ExternalLink className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
      ) : null}
    </>
  );
  return (
    <Card className="min-w-0 p-2">
      <dt className="text-[11px] leading-tight text-muted-foreground">{label}</dt>
      <dd>
        {external ? (
          <a
            href={link.href}
            target={link.href.startsWith("mailto:") ? undefined : "_blank"}
            rel={link.href.startsWith("mailto:") ? undefined : "noopener noreferrer"}
            className={className}
            title={link.title ?? link.label}
          >
            {body}
          </a>
        ) : (
          <Link href={link.href} className={className} title={link.title}>
            {body}
          </Link>
        )
      </dd>
    </Card>
  );
}

/**
 * Renders the compact invitation summary — dates, location, tabroom registration
 * deadline, extra deadlines, sites, contacts and uploaded documents — as grid cards
 * on the tournament's main page, outside the invitation modal.
 */
export function TournamentInviteSummary({ invite }: { invite: TournamentInvite }) {
  const { client, hrefs, Link } = useTournaments();
  const sidebar = useSidebar(invite);
  const place = [invite.city, invite.state, invite.country].filter(Boolean).join(", ");
  const uploads = summaryUploads(invite, sidebar, (file) => client.fileUrl(invite.id, file), (page) => `${hrefs.tournament(invite.id)}#page-${page.id}`);
  const deadlines = extraDeadlines(sidebar.deadlines, invite);
  const locations = (sidebar.groups.find((g) => g.title === "Locations")?.links ?? []).filter((l) => !isTabroomUrl(l.href));
  return (
    <div className="space-y-2">
      <dl data-invite-summary className="grid grid-cols-2 gap-2 text-sm md:grid-cols-3 lg:grid-cols-4">
        <Fact label="Dates" value={`${formatDate(invite.start, invite.tz)} – ${formatDate(invite.end, invite.tz)}`} />
        <Fact label="Location" value={place || "—"} />
        <Fact
          label="Tabroom registration"
          value={invite.reg_end ? `Closes ${formatDate(invite.reg_end, invite.tz, true)}` : "—"}
        />
        {invite.reg_start ? <Fact label="Registration Opens" value={formatDate(invite.reg_start, invite.tz, true)} /> : null}
        {deadlines.map((d) => (
          <Fact
            key={d.label}
            label={sidebar.tz ? `${d.label} (${sidebar.tz})` : d.label}
            value={d.value}
            title={d.note}
          />
        ))}
        {locations.map((link) => (
          <LinkFact key={link.href + link.label} label="Site" link={link} Link={Link} />
        ))}
        {uploads.map((item) =>
          item.href ? (
            <LinkFact key={item.key} label={item.kind} link={{ label: item.label, href: item.href, download: item.download }} Link={Link} />
          ) : (
            <Fact key={item.key} label={item.kind} value={item.label} />
          ),
        )}
        {invite.Contacts.map((c) => {
          const name = [c.first, c.last].filter(Boolean).join(" ") || c.email || "Contact";
          return c.email ? (
            <LinkFact key={`contact-${c.id}`} label="Contact" link={{ label: name, href: `mailto:${c.email}` }} Link={Link} />
          ) : (
            <Fact key={`contact-${c.id}`} label="Contact" value={name} />
          );
        })}
      </dl>
      <p className="text-sm text-muted-foreground">
        Use <span className="font-medium text-foreground">Register</span> above to sign up your interest on Debate AI.
        Official entry still happens on Tabroom when the tournament uses it.
      </p>
    </div>
  );
}

function useSidebar(invite: TournamentInvite): TournamentSidebar {
  const { client, hrefs } = useTournaments();
  const [scraped, setScraped] = useState<TournamentSidebar | null>(null);
  useEffect(() => {
    let gone = false;
    client.sidebar(invite.id).then((found) => {
      if (!gone && found) setScraped(found);
    });
    return () => {
      gone = true;
    };
  }, [client, invite.id]);
  return (
    scraped ??
    sidebarFromInvite(invite, {
      fileUrl: (file) => client.fileUrl(invite.id, file),
      pageHref: (page) => `${hrefs.tournament(invite.id)}#page-${page.id}`,
      formatDate: (value, withTime) => formatDate(value, invite.tz, withTime),
    })
  );
}

// --- Original helpers unchanged --------------------------------------------------

function summaryUploads(...) { /* same as above */ }
function htmlToText(...) { /* same as above */ }
function Fact(...) { /* same as above */ }
function LinkFact(...) { /* same as above */ }

/**
 * A tournament's public invitation: schedule, documents, contacts and pages.
 * This is rendered inside the modal, not on the main page.
 */
export function TournamentInvitePage({ invite }: { invite: TournamentInvite }) {
  const { client } = useTournaments();
  const sidebar = useSidebar(invite);
  const uploads = summaryUploads(invite, sidebar, (file) => client.fileUrl(invite.id, file), (page) => `${hrefs.tournament(invite.id)}#page-${page.id}`);
  const scheduleDays = useMemo(() => {
    if (!invite.start || !invite.end) return [];
    const from = invite.start.slice(0, 10);
    const to = invite.end.slice(0, 10);
    return SCHEDULE.filter((day) => day.date >= from && day.date <= to);
  }, [invite.start, invite.end]);
  return (
    <div className="space-y-4">
      <Section title="Schedule">
        {scheduleDays.length === 0 ? (
          <Empty>No schedule posted yet.</Empty>
        ) : (
          <ScheduleCalendar days={scheduleDays} note={SCHEDULE_NOTE} tz={invite.tz} />
        )}
      </Section>
      <div className="grid gap-4 md:grid-cols-2">
        <Section title="Documents">
          {invite.Files.length === 0 && uploads.filter((u) => u.kind === "Upload").length === 0 ? (
            <Empty>No documents posted.</Empty>
          ) : (
            <ul className="divide-y text-sm">
              {(invite.Files.length > 0
                ? invite.Files.map((file) => {
                    const href = client.fileUrl(invite.id, file);
                    const label = file.label || file.filename || "Document";
                    return { key: `file-${file.id}`, href, label };
                  })
                : uploads
                    .filter((u) => u.kind === "Upload")
                    .map((u) => ({ key: u.key, href: u.href, label: u.label }))
              ).map((file) => (
                <li key={file.key}>
                  {file.href ? (
                    <a
                      href={file.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-2 px-4 py-2 transition-colors hover:bg-accent hover:text-accent-foreground"
                    >
                      <FileText className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                      <span className="truncate">{file.label}</span>
                    </a>
                  ) : (
                    <span className="flex items-center gap-2 px-4 py-2">
                      <FileText className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                      <span className="truncate">{file.label}</span>
                    </span>
                  )}
                </li>
              ))}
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
        <Section key={page.id} id={`page-${page.id}`} title={page.title || "Information">
          {/* Tournament-authored HTML is shown as text, never injected as markup. */}
          <p className="whitespace-pre-line p-4 text-sm">{htmlToText(page.content)}</p>
        </Section>
      ))}
    </div>
  );
}
