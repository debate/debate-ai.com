/**
 * The published schedule a tournament's invitation carries, in structured
 * form: which days it runs, and for each day the time windows with what
 * happens in them (registration, postings, prelims, elims, breaks, meals,
 * awards). `ScheduleCalendar` renders this as a month calendar with a day
 * timeline attached; `TournamentInvitePage` shows only the days that fall
 * inside the tournament's own dates, so an invite whose window covers none
 * of them gets the section's empty state instead.
 */

/** What kind of entry a schedule row is; sets the color it renders with. */
export type ScheduleEntryKind = "registration" | "postings" | "prelim" | "elim" | "break" | "meal" | "awards";

/** One line of a day's schedule: a time window and what happens in it. */
export interface ScheduleEntry {
  /** The window as the invitation prints it, e.g. `8:30 AM - 10:30 AM` or `7:45 AM`. */
  time: string;
  /** What happens in the window, e.g. `Round 1`, `Postings`, `TOC Finals`. */
  label: string;
  kind: ScheduleEntryKind;
}

/** One day of the published schedule. */
export interface ScheduleDay {
  /** The day as an ISO date, `YYYY-MM-DD`. */
  date: string;
  /** The day as the invitation heads it, e.g. `Saturday, Dec. 19`. */
  label: string;
  entries: ScheduleEntry[];
}

export const SCHEDULE: ScheduleDay[] = [
  {
    date: "2026-12-18",
    label: "Friday, Dec. 18",
    entries: [{ time: "Noon - 8:00 PM", label: "Registration (online)", kind: "registration" }],
  },
  {
    date: "2026-12-19",
    label: "Saturday, Dec. 19",
    entries: [
      { time: "7:45 AM", label: "Postings", kind: "postings" },
      { time: "8:30 AM - 10:30 AM", label: "Round 1", kind: "prelim" },
      { time: "10:30 AM - 12:30 PM", label: "Round 2", kind: "prelim" },
      { time: "12:30 - 1:30 PM", label: "Lunch Break", kind: "break" },
      { time: "1:30 - 3:30 PM", label: "Round 3", kind: "prelim" },
      { time: "4:30 - 6:30 PM", label: "Round 4", kind: "prelim" },
    ],
  },
  {
    date: "2026-12-20",
    label: "Sunday, Dec. 20",
    entries: [
      { time: "7:15 AM", label: "Postings", kind: "postings" },
      { time: "8:00 AM - 10:00 AM", label: "Round 5", kind: "prelim" },
      { time: "11:00 AM - 1:00 PM", label: "TOC Round 6 / Novice Semis", kind: "elim" },
      { time: "1:00 - 2:00 PM", label: "Lunch & Awards", kind: "meal" },
      { time: "2:00 - 3:00 PM", label: "TOC Doubles / Novice Finals", kind: "elim" },
      { time: "3:45 - 4:45 PM", label: "TOC Octos", kind: "elim" },
      { time: "5:30 - 6:30 PM", label: "TOC Quarters", kind: "elim" },
      { time: "7:15 - 8:15 PM", label: "TOC Semis", kind: "elim" },
      { time: "9:00 - 10:00 PM", label: "TOC Finals", kind: "elim" },
    ],
  },
];

/** The footnote the invitation carries under its schedule. */
export const SCHEDULE_NOTE = "Elim schedule will be expedited if we are able to move along more quickly.";
