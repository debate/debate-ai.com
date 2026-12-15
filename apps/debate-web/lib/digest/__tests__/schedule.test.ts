import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { DAY_MS } from "../build";
import { DIGEST_CRON, isDigestDue, nextCronTick, nextScheduledSend } from "../schedule";
import { DIGEST_STATE_DDL } from "../tables";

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

describe("cron and migration wiring", () => {
  it("declares the digest cron in wrangler.jsonc and cloudflare.config.ts", () => {
    const wrangler = readFileSync(fileURLToPath(new URL("../../../wrangler.jsonc", import.meta.url)), "utf8");
    const cloudflare = readFileSync(fileURLToPath(new URL("../../../cloudflare.config.ts", import.meta.url)), "utf8");
    expect(wrangler.split(`"${DIGEST_CRON}"`)).toHaveLength(2);
    expect(cloudflare).toContain(`schedule: "${DIGEST_CRON}"`);
  });

  it("keeps migration 0004 and the runtime DDL the same", () => {
    const migration = readFileSync(fileURLToPath(new URL("../../../migrations/0004_email_digest.sql", import.meta.url)), "utf8");
    const normalize = (sql: string) => sql.replace(/--.*$/gm, "").replace(/\s+/g, " ").replace(/;\s*$/, "").replace(/\( /g, "(").replace(/ \)/g, ")").trim();
    expect(normalize(migration)).toBe(normalize(DIGEST_STATE_DDL));
  });
});
