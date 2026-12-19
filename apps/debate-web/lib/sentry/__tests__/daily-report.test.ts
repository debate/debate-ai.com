/**
 * @fileoverview Pins the daily Sentry digest: skip when secrets are missing,
 * write Markdown to R2 (dated + latest), optionally email, and keep the cron
 * string in step with wrangler / cloudflare config.
 */

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

vi.mock("@/lib/ai/free-chat", () => ({
  chatUntilAnswered: vi.fn(),
}));
vi.mock("@/lib/ai/provider-key", () => ({
  OPENROUTER_FREE_MODEL: "openrouter/free",
  sharedProviderKeys: () => [],
}));
vi.mock("@/lib/emails/campaign", () => ({
  cloudflareTransport: vi.fn(),
  defaultFrom: () => "Debate AI <support@debate-ai.com>",
  getCloudflareEmailBinding: () => null,
  resendTransport: vi.fn(),
}));
vi.mock("@/lib/emails/settings", () => ({
  resolveResendKey: () => null,
}));
vi.mock("@/lib/env", () => ({
  getEnv: () => undefined,
}));
vi.mock("@/lib/database/context", () => ({
  getCloudflareContext: () => null,
}));

const {
  SENTRY_DAILY_REPORT_CRON,
  SENTRY_REPORT_LATEST_KEY,
  buildReportMarkdown,
  formatIssuesFallback,
  isSentryReportKey,
  normalizeSentryIssue,
  reportDayKey,
  runDailySentryReport,
} = await import("../daily-report");

const ISSUE = normalizeSentryIssue({
  id: "1",
  shortId: "DEBATE-1",
  title: "TypeError: boom",
  culprit: "worker/index.ts",
  count: "42",
  userCount: 3,
  permalink: "https://sentry.io/issues/1/",
  lastSeen: "2026-04-16T12:00:00Z",
  firstSeen: "2026-04-15T12:00:00Z",
  level: "error",
});

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("report keys / markdown", () => {
  it("only allows sentry-reports/*.md keys", () => {
    expect(isSentryReportKey("sentry-reports/latest.md")).toBe(true);
    expect(isSentryReportKey("sentry-reports/2026-04-16.md")).toBe(true);
    expect(isSentryReportKey("db-backups/x.sql.gz")).toBe(false);
    expect(isSentryReportKey("sentry-reports/../secret.md")).toBe(false);
  });

  it("builds a dated Markdown table the team can open", () => {
    const md = buildReportMarkdown({
      org: "debate",
      project: "web",
      issues: [ISSUE],
      summary: "Ops summary",
      generatedAt: new Date("2026-04-16T14:00:00Z"),
    });
    expect(md).toContain("# Sentry daily report — 2026-04-16");
    expect(md).toContain("Ops summary");
    expect(md).toContain("DEBATE-1");
    expect(formatIssuesFallback([ISSUE])).toContain("42 events");
  });
});

describe("runDailySentryReport", () => {
  it("skips when Sentry API secrets are unset", async () => {
    const result = await runDailySentryReport({ env: {} });
    expect(result.status).toBe("skipped-unconfigured");
    expect(result.issueCount).toBe(0);
  });

  it("writes dated + latest Markdown when R2 write succeeds", async () => {
    const writeReport = vi.fn(async (_markdown: string, dayKey: string) => [dayKey, SENTRY_REPORT_LATEST_KEY]);
    const now = new Date("2026-04-16T14:00:00Z");
    const result = await runDailySentryReport({
      env: { authToken: "tok", org: "debate", project: "web" },
      fetchIssues: async () => [ISSUE],
      summarize: async () => "Summary line",
      writeReport,
      now: () => now,
    });
    expect(result.status).toBe("written");
    expect(result.markdown).toContain("Summary line");
    expect(writeReport).toHaveBeenCalledOnce();
    expect(result.reportKeys).toEqual([reportDayKey(now), SENTRY_REPORT_LATEST_KEY]);
  });

  it("emails when configured and still keeps the Markdown write", async () => {
    const writeReport = vi.fn(async (_m: string, dayKey: string) => [dayKey, SENTRY_REPORT_LATEST_KEY]);
    const sendEmail = vi.fn(async () => {});
    const result = await runDailySentryReport({
      env: {
        authToken: "tok",
        org: "debate",
        project: "web",
        reportEmail: "ops@example.com",
      },
      fetchIssues: async () => [ISSUE],
      summarize: async () => "Ops summary",
      writeReport,
      sendEmail,
      now: () => new Date("2026-04-16T14:00:00Z"),
    });
    expect(result.status).toBe("sent");
    expect(sendEmail).toHaveBeenCalledOnce();
    expect(result.email).toEqual({ ok: true });
    expect(result.reportKeys?.length).toBe(2);
  });

  it("keeps status written when email fails after a successful Markdown write", async () => {
    const result = await runDailySentryReport({
      env: {
        authToken: "tok",
        org: "debate",
        project: "web",
        reportEmail: "ops@example.com",
      },
      fetchIssues: async () => [ISSUE],
      summarize: async () => "Ops summary",
      writeReport: async (_m, dayKey) => [dayKey, SENTRY_REPORT_LATEST_KEY],
      sendEmail: async () => {
        throw new Error("mailbox full");
      },
      now: () => new Date("2026-04-16T14:00:00Z"),
    });
    expect(result.status).toBe("written");
    expect(result.email?.ok).toBe(false);
    expect(result.reportKeys?.length).toBe(2);
  });

  it("reports a failed R2 write without throwing", async () => {
    const result = await runDailySentryReport({
      env: { authToken: "tok", org: "debate", project: "web" },
      fetchIssues: async () => [ISSUE],
      summarize: async () => "Ops summary",
      writeReport: async () => {
        throw new Error("R2 put refused");
      },
    });
    expect(result.status).toBe("failed");
    expect(result.error).toMatch(/R2 put refused/);
  });

  it("runs daily on a schedule wrangler.jsonc and cloudflare.config.ts declare", () => {
    const wrangler = readFileSync(fileURLToPath(new URL("../../../wrangler.jsonc", import.meta.url)), "utf8");
    const cloudflare = readFileSync(
      fileURLToPath(new URL("../../../cloudflare.config.ts", import.meta.url)),
      "utf8",
    );
    expect(SENTRY_DAILY_REPORT_CRON.split(" ").slice(2)).toEqual(["*", "*", "*"]);
    expect(wrangler).toContain(`"${SENTRY_DAILY_REPORT_CRON}"`);
    expect(cloudflare).toContain(`schedule: "${SENTRY_DAILY_REPORT_CRON}"`);
  });
});
