import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vite-plus/test";
import {
  RANK_SNAPSHOT_CRON,
  SCHOOL_RANKINGS_CRON,
  SCHOOL_SEASONS_CRON,
  TABROOM_CACHE_WARM_CRON,
  TOPIC_STARTER_INDEX_CRON,
} from "../daily-schedule";

describe("daily D1 cron stagger", () => {
  it("declares distinct schedules in wrangler.jsonc and cloudflare.config.ts", () => {
    const wrangler = readFileSync(fileURLToPath(new URL("../../../wrangler.jsonc", import.meta.url)), "utf8");
    const cloudflare = readFileSync(fileURLToPath(new URL("../../../cloudflare.config.ts", import.meta.url)), "utf8");
    for (const cron of [
      TOPIC_STARTER_INDEX_CRON,
      SCHOOL_RANKINGS_CRON,
      RANK_SNAPSHOT_CRON,
      SCHOOL_SEASONS_CRON,
      TABROOM_CACHE_WARM_CRON,
    ]) {
      expect(wrangler).toContain(`"${cron}"`);
      expect(cloudflare).toContain(`schedule: "${cron}"`);
    }
    expect(new Set([TOPIC_STARTER_INDEX_CRON, SCHOOL_RANKINGS_CRON, RANK_SNAPSHOT_CRON, SCHOOL_SEASONS_CRON]).size).toBe(
      4,
    );
  });
});
