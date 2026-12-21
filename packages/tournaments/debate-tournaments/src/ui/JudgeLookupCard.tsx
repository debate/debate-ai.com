"use client";

/**
 * Compact Tabroom judge lookup for tooltips / popovers in tournament
 * controls and pairings. Shows the same kinds of facts as the full
 * Judge Lookup page (paradigm snippet, voting split, years judging,
 * recent rounds) using shadcn Card / Badge / Progress / Table — not a
 * full-page layout.
 */

import { Award, ExternalLink, Loader2, Maximize2 } from "lucide-react";
import { paradigmExcerpt, summarizeJudgeRecord, type JudgeProfile, type JudgeRecordRow } from "../paradigms";
import {
  Badge,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Progress,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  buttonVariants,
  cn,
} from "./primitives";

const percent = (part: number, whole: number) => (whole ? Math.round((part / whole) * 1000) / 10 : null);

/** A row's date as `Oct 4, 2025`, or as Tabroom wrote it when it isn't ISO. */
function shortDate(value: string): string {
  const date = /^\d{4}-\d{2}-\d{2}/.test(value) ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime())
    ? date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })
    : value;
}

/** Aff/neg split bar for the compact card. */
function AffNegSplit({ affVotes, negVotes }: { affVotes: number; negVotes: number }) {
  const decided = affVotes + negVotes;
  const affPct = percent(affVotes, decided);
  const negPct = percent(negVotes, decided);
  return (
    <div className="space-y-1.5" data-judge-aff-neg="">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-medium text-blue-700 dark:text-blue-400">Aff {affPct != null ? `${affPct}%` : "—"}</span>
        <span className="font-medium text-red-700 dark:text-red-400">Neg {negPct != null ? `${negPct}%` : "—"}</span>
      </div>
      <Progress
        value={affPct ?? 50}
        className="h-1.5 bg-red-500/30"
        indicatorClassName="bg-blue-600 dark:bg-blue-500"
        aria-label={affPct != null ? `${affPct}% aff, ${negPct}% neg` : "No side votes yet"}
      />
      <p className="text-[11px] text-muted-foreground">
        {affVotes} aff · {negVotes} neg
        {decided === 0 ? " · no recorded side votes" : ""}
      </p>
    </div>
  );
}

/** Newest rounds, capped for a tooltip. */
function RecentRounds({ rows }: { rows: readonly JudgeRecordRow[] }) {
  const recent = [...rows].sort((a, b) => (a.roundDate < b.roundDate ? 1 : a.roundDate > b.roundDate ? -1 : 0)).slice(0, 4);
  if (recent.length === 0) return null;
  return (
    <Table className="text-xs">
      <TableHeader>
        <TableRow>
          <TableHead className="h-7 px-2">Tourn</TableHead>
          <TableHead className="h-7 px-2">Rd</TableHead>
          <TableHead className="h-7 px-2">Vote</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {recent.map((row, i) => (
          <TableRow key={i}>
            <TableCell className="max-w-28 truncate px-2 py-1" title={`${row.Tourn.name} · ${shortDate(row.roundDate)}`}>
              {row.Tourn.name}
            </TableCell>
            <TableCell className="whitespace-nowrap px-2 py-1">{row.roundLabel}</TableCell>
            <TableCell className="px-2 py-1">
              {row.vote ? (
                <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">
                  {row.vote}
                </Badge>
              ) : (
                "—"
              )}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

export interface JudgeLookupCardProps {
  name: string;
  /** `undefined` while loading; `null` when nothing could be found. */
  profile: JudgeProfile | null | undefined;
  /** Tabroom's paradigm page, when their person id is known. */
  tabroomUrl?: string | null;
  /** Optional school / affiliation line (e.g. from a tournament judge pool). */
  school?: string | null;
  /**
   * Opens the judge's whole paradigm and qualifications in a modal. When
   * set, the name and a "Full paradigm" button call it.
   */
  onOpenFull?: () => void;
  className?: string;
}

/**
 * Compact judge lookup body: headline stats, aff/neg progress, paradigm
 * excerpt, and a short recent-round table.
 */
export function JudgeLookupCard({ name, profile, tabroomUrl, school, onOpenFull, className }: JudgeLookupCardProps) {
  if (profile === undefined) {
    return (
      <Card className={cn("border-0 shadow-none", className)} data-judge-lookup="">
        <CardContent className="flex items-center gap-2 p-3 text-sm text-muted-foreground" role="status">
          <Loader2 className="size-4 animate-spin" aria-hidden />
          Looking up {name}…
        </CardContent>
      </Card>
    );
  }
  if (profile === null) {
    return (
      <Card className={cn("border-0 shadow-none", className)} data-judge-lookup="">
        <CardContent className="space-y-2 p-3 text-sm">
          <p className="text-muted-foreground">No Tabroom paradigm or judging record found for {name}.</p>
          {tabroomUrl ? (
            <a href={tabroomUrl} target="_blank" rel="noopener noreferrer" className={buttonVariants({ variant: "outline", size: "sm" })}>
              Open on Tabroom
              <ExternalLink aria-hidden />
            </a>
          ) : null}
        </CardContent>
      </Card>
    );
  }

  const summary = summarizeJudgeRecord(profile.record);
  const excerpt = paradigmExcerpt(profile);
  const decided = summary.affVotes + summary.negVotes;
  const squirrelPct = summary.panels ? Math.round((summary.squirrels / summary.panels) * 1000) / 10 : null;

  return (
    <Card className={cn("border-0 shadow-none", className)} data-judge-lookup="">
      <CardHeader className="items-start gap-1 border-b-0 px-3 pb-0 pt-3">
        <div className="min-w-0 flex-1 space-y-0.5">
          <CardTitle className="truncate text-base">
            {onOpenFull ? (
              <button type="button" className="truncate text-left hover:text-primary hover:underline" onClick={onOpenFull} title="Full paradigm and qualifications">
                {profile.name || name}
              </button>
            ) : (
              profile.name || name
            )}
          </CardTitle>
          {school ? <p className="truncate text-xs text-muted-foreground">{school}</p> : null}
        </div>
        {tabroomUrl ? (
          <a
            href={tabroomUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={buttonVariants({ variant: "ghost", size: "sm", className: "h-7 shrink-0 px-2" })}
            title="Open paradigm on Tabroom"
          >
            Tabroom
            <ExternalLink className="size-3.5" aria-hidden />
          </a>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-3 px-3 pb-3 pt-2">
        <div className="flex flex-wrap gap-1.5">
          {profile.siteCertification ? (
            <Badge
              variant="secondary"
              className="gap-1 border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300"
              title={`Passed the certification quiz with ${profile.siteCertification.score}/${profile.siteCertification.total}`}
            >
              <Award className="size-3" aria-hidden />
              Certified
            </Badge>
          ) : null}
          {summary.yearsJudging ? (
            <Badge variant="outline" title={`${summary.yearsJudging.from}–${summary.yearsJudging.to}`}>
              {summary.yearsJudging.years}y judging
            </Badge>
          ) : null}
          <Badge variant="secondary">{summary.rounds} rounds</Badge>
          {summary.events.slice(0, 3).map((e) => (
            <Badge key={e.event} variant="outline">
              {e.event} {e.rounds}
            </Badge>
          ))}
          {profile.certifications.slice(0, 2).map((cert) => (
            <Badge key={cert.label} variant="outline" title={cert.description ?? undefined}>
              {cert.label}
            </Badge>
          ))}
        </div>

        <AffNegSplit affVotes={summary.affVotes} negVotes={summary.negVotes} />

        {squirrelPct != null ? (
          <p className="text-[11px] text-muted-foreground" title="Lone dissent on a split elim/panel">
            Squirrel rate {squirrelPct}% · {summary.squirrels} of {summary.panels} panels
            {decided ? ` · ${percent(summary.affVotes, decided)}% aff` : ""}
          </p>
        ) : null}

        {excerpt ? (
          <div className="space-y-1">
            <p className="text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">Paradigm</p>
            <p className="line-clamp-4 text-xs leading-relaxed text-foreground/90" data-judge-paradigm-excerpt="">
              {excerpt}
            </p>
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">No paradigm on file.</p>
        )}

        {summary.latest ? (
          <p className="text-[11px] text-muted-foreground">
            Last: {summary.latest.name}
            {summary.latest.date ? ` · ${shortDate(summary.latest.date)}` : ""}
          </p>
        ) : null}

        <RecentRounds rows={profile.record} />

        {onOpenFull ? (
          <button
            type="button"
            onClick={onOpenFull}
            className={buttonVariants({ variant: "outline", size: "sm", className: "w-full" })}
            data-judge-open-full=""
          >
            <Maximize2 className="size-3.5" aria-hidden />
            Full paradigm &amp; qualifications
          </button>
        ) : null}
      </CardContent>
    </Card>
  );
}
