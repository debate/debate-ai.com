/**
 * The Cloudflare Vite plugin v2 reads `cloudflare.config.ts` only. Keeping
 * wrangler.jsonc without this file fails the build. These checks pin the
 * migrated shape: Worker name, DO export, and prod-mode crons that used to
 * live under wrangler `env.production`.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vite-plus/test";
import { DIGEST_CRON } from "../digest/schedule";
import { PAIRING_INVITE_CRON } from "../pairing-invites/cron";
import { YOUTUBE_SCAN_CRON } from "../youtube/weekly-sync";
import {
  RANK_SNAPSHOT_CRON,
  SCHOOL_RANKINGS_CRON,
  SCHOOL_SEASONS_CRON,
  TABROOM_CACHE_WARM_CRON,
  TOPIC_STARTER_INDEX_CRON,
} from "../cron/daily-schedule";

/** Keep in step with `SENTRY_DAILY_REPORT_CRON` in lib/sentry/daily-report.ts. */
const SENTRY_DAILY_REPORT_CRON = "0 14 * * *";

const configPath = fileURLToPath(new URL("../../cloudflare.config.ts", import.meta.url));
const config = readFileSync(configPath, "utf8");

describe("cloudflare.config.ts", () => {
  it("is a finished cf migrate (no incomplete throw)", () => {
    expect(config).not.toMatch(/Migration incomplete/);
    expect(config).not.toMatch(/TODO\(@cloudflare\)/);
  });

  it("keeps the production Worker name and DebateRoomSignal export", () => {
    expect(config).toContain('name: "d-ebate-app"');
    expect(config).toContain("DebateRoomSignal");
    expect(config).toContain('exports.durableObject({ storage: "sqlite" })');
  });

  it("puts former env.production crons under mode prod, not Vite production", () => {
    expect(config).toContain('case "prod"');
    expect(config).not.toContain('case "production"');
    expect(config).toContain(`schedule: "${YOUTUBE_SCAN_CRON}"`);
    expect(config).toContain(`schedule: "${DIGEST_CRON}"`);
    expect(config).toContain(`schedule: "${SENTRY_DAILY_REPORT_CRON}"`);
    expect(config).toContain(`schedule: "${PAIRING_INVITE_CRON}"`);
    expect(config).toContain(`schedule: "${TOPIC_STARTER_INDEX_CRON}"`);
    expect(config).toContain(`schedule: "${SCHOOL_RANKINGS_CRON}"`);
    expect(config).toContain(`schedule: "${RANK_SNAPSHOT_CRON}"`);
    expect(config).toContain(`schedule: "${SCHOOL_SEASONS_CRON}"`);
    expect(config).toContain(`schedule: "${TABROOM_CACHE_WARM_CRON}"`);
  });

  it("registers the weekly Elo snapshot cron on the default Worker build", () => {
    const defaultMode = config.slice(config.indexOf("default:"));
    expect(defaultMode).toContain(`schedule: "${RANK_SNAPSHOT_CRON}"`);
    expect(defaultMode).toContain('schedule: "0 8 * * MON"');
    expect(defaultMode).toContain('schedule: "0 7 * * SUN"');
  });

  it("binds CF_VERSION_METADATA for Sentry release tagging", () => {
    expect(config).toContain("CF_VERSION_METADATA: bindings.versionMetadata()");
  });

  it("binds VINEXT_KV_CACHE for the vinext ISR data cache in both modes", () => {
    const matches = config.match(/VINEXT_KV_CACHE:\s*bindings\.kv\(\{\}\)/g) ?? [];
    expect(matches).toHaveLength(2);
  });

  it("binds the per-IP D1 rate limiters in both modes", () => {
    expect(config.match(/D1_IP_BURST_LIMITER:\s*bindings\.rateLimit/g) ?? []).toHaveLength(2);
    expect(config.match(/D1_IP_SUSTAINED_LIMITER:\s*bindings\.rateLimit/g) ?? []).toHaveLength(2);
    expect(config).toContain("simple: { limit: 300, period: 10 }");
    expect(config).toContain("simple: { limit: 1200, period: 60 }");
  });
});
