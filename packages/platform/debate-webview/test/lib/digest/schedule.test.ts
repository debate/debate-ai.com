import { describe, expect, it } from "vite-plus/test";
import { DAY_MS } from "../../../src/lib/digest/build";
import { isDigestDue, nextCronTick, nextScheduledSend } from "../../../src/lib/digest/schedule";

const FIRST = Date.UTC(2026, 11, 1, 15);

describe("monthly schedule", () => {
  it("is due when never sent and after a month, not before", () => {
    expect(isDigestDue(null, FIRST)).toBe(true);
    expect(isDigestDue(FIRST - 10 * DAY_MS, FIRST)).toBe(false);
    expect(isDigestDue(FIRST - 30 * DAY_MS, FIRST)).toBe(true);
    expect(isDigestDue(FIRST - 30 * DAY_MS + 60_000, FIRST)).toBe(true);
  });

  it("finds the next 1st-of-month 15:00 UTC tick", () => {
    expect(new Date(FIRST).getUTCDate()).toBe(1);
    expect(nextCronTick(FIRST)).toBe(FIRST);
    expect(nextCronTick(FIRST + 1)).toBe(Date.UTC(2027, 0, 1, 15));
    expect(nextCronTick(FIRST - 3 * DAY_MS)).toBe(FIRST);
  });

  it("schedules the next send a month after the last, and never in the past", () => {
    expect(nextScheduledSend(FIRST, FIRST + 60_000)).toBe(Date.UTC(2027, 0, 1, 15));
    expect(nextScheduledSend(FIRST, FIRST + 10 * DAY_MS)).toBe(Date.UTC(2027, 0, 1, 15));
    expect(nextScheduledSend(null, FIRST - DAY_MS)).toBe(FIRST);
    expect(nextScheduledSend(FIRST - 60 * DAY_MS, FIRST + DAY_MS)).toBe(Date.UTC(2027, 0, 1, 15));
  });
});
