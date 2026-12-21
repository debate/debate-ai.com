// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vite-plus/test";
import type { TournamentInvite } from "../src/ui/client";
import { TournamentInvitePage } from "../src/ui/pages/TournamentInvitePage";
import { ScheduleCalendar } from "../src/ui/schedule";
import { parseTimeWindow, googleEntryEvent, googleCalendarUrl } from "../src/ui/schedule/google";
import { SCHEDULE } from "../src/ui/schedule";
import { click, render, text, unmountAll } from "./helpers/dom";

afterEach(unmountAll);

const invite = (start: string, end: string): TournamentInvite => ({
  id: 9,
  name: "Holiday Fiesta",
  city: "Austin",
  state: "TX",
  country: "US",
  tz: "America/Chicago",
  webname: "fiesta",
  start,
  end,
  reg_start: null,
  reg_end: null,
  Files: [],
  Webpages: [],
  Events: [],
  Contacts: [],
});

describe("TournamentInvitePage schedule", () => {
  it("shows the calendar section when the invite's dates cover the published days", async () => {
    const el = await render(<TournamentInvitePage invite={invite("2026-12-18T18:00:00Z", "2026-12-21T06:00:00Z")} />);
    expect(text(el)).toContain("Schedule");
    expect(text(el)).toContain("December 2026");
    expect(text(el)).toContain("Friday, Dec. 18");
    expect(text(el)).toContain("Registration (online)");
    expect(text(el)).toContain("Noon - 8:00 PM");
    expect(text(el)).toContain("Elim schedule will be expedited if we are able to move along more quickly.");
  });

  it("attaches the selected day's timeline to the calendar", async () => {
    const el = await render(<ScheduleCalendar />, null);
    expect(text(el)).toContain("Friday, Dec. 18");
    await click(el.querySelector('[data-schedule-day="2026-12-20"]'));
    expect(text(el)).toContain("Sunday, Dec. 20");
    expect(text(el)).toContain("9 entries");
    expect(text(el)).toContain("TOC Round 6 / Novice Semis");
    expect(text(el)).toContain("TOC Octos");
    expect(text(el)).toContain("TOC Finals");
    // Days outside the published schedule are not selectable.
    expect(el.querySelector('[data-schedule-day="2026-12-24"]')).toBeNull();
  });

  it("offers only the days inside the tournament's dates", async () => {
    const el = await render(<TournamentInvitePage invite={invite("2026-12-19T14:00:00Z", "2026-12-21T06:00:00Z")} />);
    expect(el.querySelector('[data-schedule-day="2026-12-18"]')).toBeNull();
    expect(text(el)).toContain("Saturday, Dec. 19");
    expect(text(el)).toContain("Round 4");
  });

  it("says so when the invite's dates cover no published schedule day", async () => {
    const el = await render(<TournamentInvitePage invite={invite("2026-03-06T15:00:00Z", "2026-03-08T23:00:00Z")} />);
    expect(text(el)).toContain("No schedule posted yet.");
    expect(text(el)).not.toContain("December 2026");
  });
});

describe("schedule Google Calendar links", () => {
  it("parses the time windows from the schedule entries", () => {
    expect(parseTimeWindow("8:30 AM - 10:30 AM")).toEqual({ start: 510, end: 630 });
    expect(parseTimeWindow("Noon - 8:00 PM")).toEqual({ start: 720, end: 1200 });
    expect(parseTimeWindow("12:30 - 1:30 PM")).toEqual({ start: 750, end: 810 });
    expect(parseTimeWindow("7:45 AM")).toEqual({ start: 465, end: 465 });
    expect(parseTimeWindow("not a time")).toBeNull();
  });

  it("builds a Google Calendar URL for one entry", () => {
    const event = googleEntryEvent(SCHEDULE[1], { time: "8:30 AM - 10:30 AM", label: "Round 1", kind: "prelim" });
    expect(event).toEqual({ title: "Round 1", start: "20261219T083000", end: "20261219T103000" });
    const url = googleCalendarUrl(event!.title, event!.start, event!.end, event!.title, "America/Chicago");
    expect(url).toContain("action=TEMPLATE");
    expect(url).toMatch(/text=Round/);
    expect(url).toMatch(/dates=20261219T083000%2F20261219T103000/);
    expect(url).toContain("ctz=America%2FChicago");
  });

  it("adds a Google Calendar link for each entry of the selected day", async () => {
    const el = await render(<ScheduleCalendar />, null);
    const links = el.querySelectorAll('a[href^="https://calendar.google.com/calendar/render"]');
    expect(links.length).toBe(1); // only the first (Friday) day's single entry is shown
    expect(links[0]?.getAttribute("href")).toContain("action=TEMPLATE");
    expect(links[0]?.getAttribute("aria-label")).toBe("Add Registration (online) to Google Calendar");
  });
});
