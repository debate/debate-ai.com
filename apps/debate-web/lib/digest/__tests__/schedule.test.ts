import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { DAY_MS } from "../build";
import { DIGEST_CRON, isDigestDue, nextCronTick, nextScheduledSend } from "../schedule";
import { DIGEST_STATE_DDL } from "../tables";

const TUESDAY = Date.UTC(2026, 11, 1, 15);

describe("biweekly schedule", () => {
  it("is due when never sent and after two weeks, not before", () => {
    expect(isDigestDue(null, TUESDAY)).toBe(true);
    expect(isDigestDue(TUESDAY - 7 * DAY_MS, TUESDAY)).toBe(false);
    expect(isDigestDue(TUESDAY - 14 * DAY_MS, TUESDAY)).toBe(true);
    expect(isDigestDue(TUESDAY - 14 * DAY_MS + 60_000, TUESDAY)).toBe(true);
  });

  it("finds the next Tuesday 15:00 UTC tick", () => {
    expect(new Date(TUESDAY).getUTCDay()).toBe(2);
    expect(nextCronTick(TUESDAY)).toBe(TUESDAY);
    expect(nextCronTick(TUESDAY + 1)).toBe(TUESDAY + 7 * DAY_MS);
    expect(nextCronTick(TUESDAY - 3 * DAY_MS)).toBe(TUESDAY);
  });

  it("schedules the next send two weeks after the last, and never in the past", () => {
    expect(nextScheduledSend(TUESDAY, TUESDAY + 60_000)).toBe(TUESDAY + 14 * DAY_MS);
    expect(nextScheduledSend(TUESDAY, TUESDAY + 3 * DAY_MS)).toBe(TUESDAY + 14 * DAY_MS);
    expect(nextScheduledSend(null, TUESDAY - DAY_MS)).toBe(TUESDAY);
    expect(nextScheduledSend(TUESDAY - 60 * DAY_MS, TUESDAY + DAY_MS)).toBe(TUESDAY + 7 * DAY_MS);
  });
});

describe("cron and migration wiring", () => {
  it("declares the digest cron in wrangler.jsonc, once", () => {
    const wrangler = readFileSync(fileURLToPath(new URL("../../../wrangler.jsonc", import.meta.url)), "utf8");
    expect(wrangler.split(`"${DIGEST_CRON}"`)).toHaveLength(2);
  });

  it("keeps migration 0004 and the runtime DDL the same", () => {
    const migration = readFileSync(fileURLToPath(new URL("../../../migrations/0004_email_digest.sql", import.meta.url)), "utf8");
    const normalize = (sql: string) => sql.replace(/--.*$/gm, "").replace(/\s+/g, " ").replace(/;\s*$/, "").replace(/\( /g, "(").replace(/ \)/g, ")").trim();
    expect(normalize(migration)).toBe(normalize(DIGEST_STATE_DDL));
  });
});
