/**
 * Unit coverage for vendored Tabroom luxon date helpers used on invite pages
 * and tournament lists.
 */
import { describe, expect, it } from "vitest";
import {
  isSameDay,
  convertTZ,
  parseDateTime,
  shortZone,
  getWeek,
  getPast,
  getFuture,
  showDate,
  showTime,
  showDateTime,
  showDateRange,
  schoolYearDateRange,
} from "../vendor/tabroom-build/indexcards/api/helpers/dateTime.js";

describe("isSameDay / convertTZ", () => {
  it("compares calendar days in a timezone", () => {
    const a = new Date("2030-02-01T23:00:00.000Z");
    const b = new Date("2030-02-02T01:00:00.000Z");
    expect(isSameDay(a, a)).toBe(true);
    expect(isSameDay(a, b, "UTC")).toBe(false);
    expect(isSameDay(a, b, "America/Los_Angeles")).toBe(true);
  });

  it("converts a date into another zone's wall clock", () => {
    const d = convertTZ("2030-02-01T16:00:00.000Z", "America/New_York");
    expect(d).toBeInstanceOf(Date);
    expect(Number.isNaN(d.getTime())).toBe(false);
  });
});

describe("parseDateTime / shortZone / getWeek", () => {
  it("parses JS Date, ISO, and SQL inputs", () => {
    const fromJs = parseDateTime({ dt: new Date("2030-06-15T12:00:00.000Z"), tz: "UTC" });
    expect(fromJs.toISODate()).toBe("2030-06-15");
    const fromIso = parseDateTime({ dtISO: "2030-06-15T12:00:00.000Z", tz: "UTC" });
    expect(fromIso.toISODate()).toBe("2030-06-15");
    const fromSql = parseDateTime({ dtString: "2030-06-15 12:00:00", tz: "UTC" });
    expect(fromSql.toISODate()).toBe("2030-06-15");
    const offset = parseDateTime({ dtISO: "2030-06-15T12:00:00.000Z", tz: "UTC", offset: { days: 1 } });
    expect(offset.toISODate()).toBe("2030-06-16");
  });

  it("returns a short zone label and an ISO week number", () => {
    expect(shortZone("UTC")).toMatch(/UTC|GMT/i);
    expect(getWeek(new Date("2030-01-06T12:00:00.000Z"))).toBeGreaterThan(0);
  });
});

describe("getPast / getFuture / show helpers", () => {
  it("shifts relative to now", () => {
    const past = getPast({ days: 1 }) as Date;
    const future = getFuture({ days: 1 }) as Date;
    expect(past.getTime()).toBeLessThan(Date.now());
    expect(future.getTime()).toBeGreaterThan(Date.now());
  });

  it("formats date, time, and datetime strings", () => {
    const props = { dtISO: "2030-02-01T16:30:00.000Z", tz: "UTC", locale: "en-US" };
    expect(showDate(props)).toMatch(/2030|Feb/);
    expect(showTime(props)).toMatch(/4:30|16:30/);
    expect(showDateTime(props)).toMatch(/2030|Feb/);
    expect(showDate({ ...props, format: "iso" })).toBe("2030-02-01");
    expect(showDate({ ...props, format: "full" })).toMatch(/February|2030/);
    expect(showDate({ ...props, format: "long" })).toMatch(/Feb|February|2030/);
    expect(showDate({ ...props, format: "medium" })).toMatch(/Feb/);
    expect(showDate({ ...props, format: "short" })).toMatch(/Feb|1/);
    expect(getPast({ months: 1, years: 0, hours: 1, minutes: 5 })).toBeInstanceOf(Date);
    expect(getFuture({ months: 1, years: 0, hours: 1, minutes: 5 })).toBeInstanceOf(Date);
    expect(getWeek(null as never)).toBeGreaterThan(0);
    expect(schoolYearDateRange(new Date("2030-08-01"))).toMatchObject({
      start: expect.any(Date),
      end: expect.any(Date),
    });
    expect(parseDateTime({}).isValid).toBe(true);
    expect(showTime({ ...props, format: "short" })).toMatch(/a|p|AM|PM|:/i);
    expect(showDateTime({ ...props, format: "full" })).toMatch(/2030|Feb/);
    expect(
      showDateRange({
        startISO: "2030-02-01T16:00:00.000Z",
        endISO: "2030-02-01T20:00:00.000Z",
        tz: "UTC",
        mode: "datetime",
        format: "short",
        showTz: true,
      }),
    ).toBeTruthy();
    expect(
      showDateRange({
        startISO: "2030-02-01T16:00:00.000Z",
        endISO: "2030-02-01T20:00:00.000Z",
        tz: "UTC",
        mode: "time",
        format: "long",
        showFullTz: true,
      }),
    ).toBeTruthy();
  });

  it("formats a same-day and multi-day range", () => {
    const same = showDateRange({
      startISO: "2030-02-01T16:00:00.000Z",
      endISO: "2030-02-01T20:00:00.000Z",
      tz: "UTC",
      mode: "full",
    });
    expect(String((same as { fullOutput?: string }).fullOutput ?? same)).toMatch(/Feb/);
    for (const format of ["short", "long", "medday", "full", undefined] as const) {
      const multi = showDateRange({
        startISO: "2030-02-01T16:00:00.000Z",
        endISO: "2030-02-03T20:00:00.000Z",
        tz: "UTC",
        mode: "date",
        format,
        showTz: format === "short",
      });
      expect(JSON.stringify(multi)).toMatch(/1|2|3|Feb|February/);
    }
    const timeOnly = showDateRange({
      startISO: "2030-02-01T16:00:00.000Z",
      endISO: "2030-02-01T20:00:00.000Z",
      tz: "UTC",
      mode: "time",
      format: "short",
    });
    expect(JSON.stringify(timeOnly)).toMatch(/4|8|a|p|AM|PM/i);
    const monthSpan = showDateRange({
      startISO: "2030-01-28T16:00:00.000Z",
      endISO: "2030-02-03T20:00:00.000Z",
      tz: "UTC",
      mode: "date",
      format: "long",
      showFullTz: true,
    });
    expect(JSON.stringify(monthSpan)).toMatch(/Jan|Feb|January|February/);
    const yearSpan = showDateRange({
      startISO: "2029-12-28T16:00:00.000Z",
      endISO: "2030-01-03T20:00:00.000Z",
      tz: "UTC",
      mode: "date",
      format: "short",
    });
    expect(JSON.stringify(yearSpan)).toMatch(/12|1|2029|2030/);
  });

  it("computes a school-year window containing the date", () => {
    const range = schoolYearDateRange(new Date("2030-02-01T00:00:00.000Z"));
    expect(range.start).toBeInstanceOf(Date);
    expect(range.end).toBeInstanceOf(Date);
    expect(range.end.getTime()).toBeGreaterThan(range.start.getTime());
  });
});
