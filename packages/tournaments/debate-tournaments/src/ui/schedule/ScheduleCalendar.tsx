"use client";

/**
 * A tournament's schedule as a shadcn-style calendar: a month grid whose
 * competition days are marked and selectable, with the chosen day's timeline
 * attached beside it — the `DebateMajorsCalendar` pattern (shadcn primitives,
 * custom calendar logic in this package; the app has no shared UI package),
 * scaled from a whole season down to one tournament's days.
 *
 * Only days the schedule names are selectable; the rest of the month renders
 * as inert text, and the "today" ring is applied on the client only so server
 * and client HTML never disagree about which day is current.
 */

import { useEffect, useMemo, useState } from "react";
import { CalendarDays, CalendarPlus } from "lucide-react";
import { Badge, cn } from "../primitives";
import { Empty } from "../shared";
import { SCHEDULE, SCHEDULE_NOTE, type ScheduleDay, type ScheduleEntry, type ScheduleEntryKind } from "./data";
import { googleEntryEvent, googleCalendarUrl } from "./google";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

/** Dot and badge classes per entry kind, on the calendar and the timeline. */
const KIND_TONES: Record<ScheduleEntryKind, { dot: string; badge: string; label: string }> = {
  registration: { dot: "bg-emerald-500", badge: "text-emerald-700 dark:text-emerald-400", label: "Registration" },
  postings: { dot: "bg-sky-500", badge: "text-sky-700 dark:text-sky-400", label: "Postings" },
  prelim: { dot: "bg-blue-500", badge: "text-blue-700 dark:text-blue-400", label: "Prelim" },
  elim: { dot: "bg-amber-500", badge: "text-amber-700 dark:text-amber-400", label: "Elim" },
  break: { dot: "bg-muted-foreground/40", badge: "text-muted-foreground", label: "Break" },
  meal: { dot: "bg-violet-500", badge: "text-violet-700 dark:text-violet-400", label: "Meal" },
  awards: { dot: "bg-rose-500", badge: "text-rose-700 dark:text-rose-400", label: "Awards" },
};

/** Local YYYY-MM-DD, matching the season calendar's `iso()` helper. */
function iso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Local-noon Date for an ISO day, so weekday math lands on the calendar day. */
function noon(date: string): Date {
  return new Date(`${date}T12:00:00`);
}

/** "December 2026". */
function monthTitle(d: Date): string {
  return d.toLocaleDateString("en-US", { month: "long", year: "numeric" });
}

interface MonthCell {
  /** ISO date, or null for the blank cells before the month starts. */
  date: string | null;
  day: number;
}

/**
 * The cells of one month grid, Monday-first: `lead` blanks, then each day of
 * the month.
 */
function monthCells(year: number, month: number): MonthCell[] {
  const lead = (new Date(year, month, 1).getDay() + 6) % 7;
  const days = new Date(year, month + 1, 0).getDate();
  const cells: MonthCell[] = Array.from({ length: lead }, () => ({ date: null, day: 0 }));
  for (let day = 1; day <= days; day++) {
    const date = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    cells.push({ date, day });
  }
  return cells;
}

export interface ScheduleCalendarProps {
  /** The days to show; defaults to the published {@link SCHEDULE}. */
  days?: ScheduleDay[];
  /** The footnote under the timeline, e.g. the expedite note. */
  note?: string | null;
  /**
   * The invitation's time zone, e.g. `America/Chicago`; used for the
   * "add to Google Calendar" links so their times resolve in the right zone.
   */
  tz?: string | null;
}

export function ScheduleCalendar({ days = SCHEDULE, note = SCHEDULE_NOTE, tz = null }: ScheduleCalendarProps) {
  const byDate = useMemo(() => new Map(days.map((d) => [d.date, d])), [days]);
  const [selected, setSelected] = useState(days[0]?.date ?? "");
  // The today ring is client-only, so server and client HTML agree.
  const [today, setToday] = useState("");
  useEffect(() => setToday(iso(new Date())), []);

  const months = useMemo(() => {
    const seen = new Map<string, { year: number; month: number }>();
    for (const day of days) {
      const d = noon(day.date);
      seen.set(`${d.getFullYear()}-${d.getMonth()}`, { year: d.getFullYear(), month: d.getMonth() });
    }
    return [...seen.values()].sort((a, b) => a.year - b.year || a.month - b.month);
  }, [days]);

  const kinds = useMemo(() => {
    const present = new Set<ScheduleEntryKind>();
    for (const day of days) for (const entry of day.entries) present.add(entry.kind);
    return [...present];
  }, [days]);

  if (days.length === 0) return <Empty>No schedule posted yet.</Empty>;
  const active = byDate.get(selected) ?? days[0];

  return (
    <div className="grid gap-4 p-4 md:grid-cols-[auto_1fr] md:items-start">
      <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-1">
        {months.map(({ year, month }) => (
          <div key={`${year}-${month}`} className="w-fit rounded-xl border border-border bg-card p-3">
            <div className="mb-2 text-center text-sm font-semibold">{monthTitle(new Date(year, month, 1))}</div>
            <div className="mb-1 grid grid-cols-7 text-center text-[10px] uppercase text-muted-foreground">
              {WEEKDAYS.map((name) => (
                <span key={name}>{name}</span>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1 text-center text-xs">
              {monthCells(year, month).map((cell, i) => {
                if (!cell.date) return <span key={`blank-${i}`} />;
                const day = byDate.get(cell.date);
                const isToday = today === cell.date;
                const isSelected = cell.date === active.date;
return day ? (
                  <button
                    type="button"
                    key={cell.date}
                    data-schedule-day={cell.date}
                    aria-pressed={isSelected}
                    onClick={() => setSelected(cell.date as string)}
                    title={`${day.label} — ${day.entries.length} ${day.entries.length === 1 ? "entry" : "entries"}`}
                    className={cn(
                      "flex aspect-square w-8 flex-col items-center justify-center rounded-md transition-colors",
                      isSelected
                        ? "bg-primary text-primary-foreground"
                        : "hover:bg-accent hover:text-accent-foreground",
                      isToday && !isSelected && "ring-1 ring-inset ring-primary/50",
                    )}
                  >
                    {cell.day}
                    {day.entries.length > 0 && (
                      <span
                        aria-hidden
                        className={cn(
                          "mt-0.5 h-1 w-1 rounded-full",
                          isSelected ? "bg-primary-foreground" : KIND_TONES[day.entries[0].kind].dot,
                        )}
                      />
                    )}
                  </button>
                ) : (
                  <span
                    key={cell.date}
                    className={cn(
                      "flex aspect-square w-8 items-center justify-center rounded-md text-muted-foreground/70",
                      isToday && "ring-1 ring-inset ring-primary/30",
                    )}
                  >
                    {cell.day}
                  </span>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2 pb-3 text-xs text-muted-foreground">
          <CalendarDays className="h-4 w-4" aria-hidden />
          {kinds.map((kind) => (
            <span key={kind} className="inline-flex items-center gap-1">
              <span aria-hidden className={cn("h-1.5 w-1.5 rounded-full", KIND_TONES[kind].dot)} />
              {KIND_TONES[kind].label}
            </span>
          ))}
        </div>
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
            <h3 className="text-sm font-semibold">{active.label}</h3>
            <Badge variant="secondary">
              {active.entries.length} {active.entries.length === 1 ? "entry" : "entries"}
            </Badge>
          </div>
          <ol className="divide-y divide-border">
            {active.entries.map((entry) => (
              <ScheduleRow key={`${entry.time}-${entry.label}`} entry={entry} day={active} tz={tz} />
            ))}
          </ol>
        </div>
        {note ? <p className="pt-2 text-xs text-muted-foreground">{note}</p> : null}
      </div>
    </div>
  );
}

/** One timeline row: the window, a kind badge, and what happens in it. */
function ScheduleRow({ entry, day, tz }: { entry: ScheduleEntry; day: ScheduleDay; tz?: string | null }) {
  const tone = KIND_TONES[entry.kind];
  // An "add to Google Calendar" link for the entry's own window, so adding
  // the row's event to the user's calendar is one click away.
  const event = googleEntryEvent(day, entry);
  return (
    <li className="flex items-center gap-3 px-4 py-2.5">
      <span className="w-32 shrink-0 text-xs tabular-nums text-muted-foreground">{entry.time}</span>
      <span aria-hidden className={cn("h-1.5 w-1.5 shrink-0 rounded-full", tone.dot)} />
      <span className={cn("w-[6.5rem] shrink-0 text-[10px] font-semibold uppercase tracking-wide", tone.badge)}>
        {tone.label}
      </span>
      <span className="min-w-0 flex-1 text-sm font-medium">{entry.label}</span>
      {event ? (
        <a
          href={googleCalendarUrl(event.title, event.start, event.end, event.title, tz)}
          target="_blank"
          rel="noopener noreferrer"
          title={`Add ${event.title} to Google Calendar`}
          aria-label={`Add ${event.title} to Google Calendar`}
          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          <CalendarPlus className="h-4 w-4" aria-hidden />
        </a>
      ) : null}
    </li>
  );
}
