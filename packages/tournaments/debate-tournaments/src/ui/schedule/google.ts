/**
 * Builds Google Calendar "add event" URLs for the schedule entries, so a
 * tournament's invite calendar can offer "add this event" on every entry.
 * Times are read from the entry's own window ("8:30 AM - 10:30 AM", "7:45 AM")
 * and resolved in the day the entry belongs to, with the invitation's time
 * zone attached to the URL.
 */

import type { ScheduleDay, ScheduleEntry } from "./data";

/** Pads a number to two digits, for the Google datetime format. */
const pad = (n: number) => String(n).padStart(2, "0");

/** A clock or hour string to minutes since midnight: "8:30 AM" → 510. */
function parseClock(text: string): number | null {
  const t = text.trim();
  if (/^noon$/i.test(t)) return 12 * 60;
  if (/^midnight$/i.test(t)) return 0;
  const m = /^(\d{1,2}):(\d{2})\s*(am|pm)?$/i.exec(t);
  if (!m) return null;
  let h = Number(m[1]);
  if (m[3]?.toLowerCase() === "pm" && h < 12) h += 12;
  if (m[3]?.toLowerCase() === "am" && h === 12) h = 0;
  if (h > 23 || Number(m[2]) > 59) return null;
  return h * 60 + Number(m[2]);
}

/**
 * An entry's time window as minutes since midnight: "8:30 AM - 10:30 AM" →
 * { start: 510, end: 630 }, "Noon - 8:00 PM" → { start: 720, end: 1200 },
 * "7:45 AM" → { start: 465, end: 465 } (a point event).
 */
export function parseTimeWindow(time: string): { start: number; end: number } | null {
  const parts = time.split(/\s+-\s+/).map((s) => s.trim());
  if (parts.length === 1) {
    const start = parseClock(parts[0]);
    return start == null ? null : { start, end: start };
  }
  if (parts.length !== 2) return null;
  const start = parseClock(parts[0]);
  const end = parseClock(parts[1]);
  if (start == null || end == null || end < start) return null;
  return { start, end };
}

/** A Google Calendar datetime for a day and minutes since midnight. */
function googleDate(day: ScheduleDay, minutes: number): string {
  const date = day.date.replace(/-/g, "");
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${date}T${pad(h)}${pad(m)}00`;
}

export interface GoogleEntryEvent {
  /** The event title. */
  title: string;
  /** Google Calendar start datetime, e.g. "20261219T083000". */
  start: string;
  /** Google Calendar end datetime. */
  end: string;
}

/** The Google Calendar event for one schedule entry, or null when its window can't be read. */
export function googleEntryEvent(day: ScheduleDay, entry: ScheduleEntry): GoogleEntryEvent | null {
  const window = parseTimeWindow(entry.time);
  if (!window) return null;
  return { title: entry.label, start: googleDate(day, window.start), end: googleDate(day, window.end) };
}

/** A Google Calendar "add event" URL for one event. */
export function googleCalendarUrl(title: string, start: string, end: string, details?: string, tz?: string | null): string {
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: title,
    dates: `${start}/${end}`,
  });
  if (details) params.set("details", details);
  if (tz) params.set("ctz", tz);
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
