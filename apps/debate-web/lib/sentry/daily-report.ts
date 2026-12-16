/**
 * @fileoverview Daily Sentry issues digest for the Worker cron.
 *
 * Fetches the top unresolved issues from the Sentry Issues API, asks an LLM
 * (OpenRouter free router when configured) for a short ops summary, then
 * writes a durable Markdown file to the `DB_BACKUPS` R2 bucket under
 * `sentry-reports/`. Optional email delivery still works via Resend or the
 * Worker `EMAIL` binding (`SENTRY_REPORT_EMAIL` / `ADMIN_EMAIL`).
 *
 * Admins open the latest report at `/api/admin/sentry-reports` (or a dated
 * key with `?key=sentry-reports/YYYY-MM-DD.md`). Secrets are never invented
 * here — unset auth / org / project skips the fetch.
 * @module lib/sentry/daily-report
 */

import { chatUntilAnswered } from "@/lib/ai/free-chat";
import { OPENROUTER_FREE_MODEL, sharedProviderKeys } from "@/lib/ai/provider-key";
import { getCloudflareContext } from "@/lib/database/context";
import { describeError } from "@/lib/database/errors";
import {
  cloudflareTransport,
  defaultFrom,
  getCloudflareEmailBinding,
  resendTransport,
  type Transport,
} from "@/lib/emails/campaign";
import { resolveResendKey } from "@/lib/emails/settings";
import { getEnv } from "@/lib/env";

/** Every day at 14:00 UTC. Must match wrangler.jsonc / cloudflare.config.ts. */
export const SENTRY_DAILY_REPORT_CRON = "0 14 * * *";

export const SENTRY_ISSUES_LIMIT = 10;

/** R2 key prefix in the `DB_BACKUPS` bucket — durable, admin-readable Markdown. */
export const SENTRY_REPORT_PREFIX = "sentry-reports/";

export const SENTRY_REPORT_LATEST_KEY = `${SENTRY_REPORT_PREFIX}latest.md`;

const SENTRY_API = "https://sentry.io/api/0";

export interface SentryIssueSummary {
  id: string;
  shortId: string;
  title: string;
  culprit: string;
  count: string;
  userCount: number;
  permalink: string;
  lastSeen: string;
  firstSeen: string;
  level: string;
}

export type DailyReportStatus =
  | "sent"
  | "written"
  | "skipped-unconfigured"
  | "skipped-no-issues"
  | "failed";

export interface DailyReportResult {
  status: DailyReportStatus;
  issueCount: number;
  summary: string;
  markdown?: string;
  /** R2 object keys written (dated + latest). */
  reportKeys?: string[];
  email?: { ok: boolean; error?: string };
  error?: string;
}

export interface SentryReportBucket {
  put(
    key: string,
    value: string,
    options?: { httpMetadata?: { contentType?: string }; customMetadata?: Record<string, string> },
  ): Promise<unknown>;
  get(key: string): Promise<{ body: ReadableStream; httpMetadata?: { contentType?: string }; size: number } | null>;
}

export interface DailyReportDeps {
  fetchIssues?: (opts: {
    org: string;
    project: string;
    token: string;
    limit: number;
  }) => Promise<SentryIssueSummary[]>;
  summarize?: (issues: SentryIssueSummary[]) => Promise<string>;
  writeReport?: (markdown: string, dayKey: string) => Promise<string[]>;
  sendEmail?: (to: string, subject: string, text: string) => Promise<void>;
  now?: () => Date;
  env?: {
    authToken?: string;
    org?: string;
    project?: string;
    reportEmail?: string;
  };
}

function readReportEnv(deps: DailyReportDeps) {
  return {
    authToken: deps.env?.authToken ?? getEnv("SENTRY_AUTH_TOKEN")?.trim(),
    org: deps.env?.org ?? getEnv("SENTRY_ORG")?.trim(),
    project: deps.env?.project ?? getEnv("SENTRY_PROJECT")?.trim(),
    reportEmail:
      deps.env?.reportEmail ??
      getEnv("SENTRY_REPORT_EMAIL")?.trim() ??
      getEnv("ADMIN_EMAIL")?.trim(),
  };
}

/** True for keys this feature writes — the admin route serves nothing else. */
export function isSentryReportKey(key: string): boolean {
  return key.startsWith(SENTRY_REPORT_PREFIX) && !key.includes("..") && key.endsWith(".md");
}

/** UTC calendar day used in the dated object key. */
export function reportDayStamp(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function reportDayKey(now: Date = new Date()): string {
  return `${SENTRY_REPORT_PREFIX}${reportDayStamp(now)}.md`;
}

/** The `DB_BACKUPS` binding, when it supports `put` (real R2 does). */
export function getSentryReportBucket(): SentryReportBucket | null {
  const bucket = getCloudflareContext()?.env?.DB_BACKUPS as SentryReportBucket | undefined;
  return bucket && typeof bucket.put === "function" && typeof bucket.get === "function" ? bucket : null;
}

/** Maps a Sentry Issues API row into the fields the digest needs. */
export function normalizeSentryIssue(raw: Record<string, unknown>): SentryIssueSummary {
  return {
    id: String(raw.id ?? ""),
    shortId: String(raw.shortId ?? raw.id ?? ""),
    title: String(raw.title ?? "(untitled)"),
    culprit: String(raw.culprit ?? ""),
    count: String(raw.count ?? "0"),
    userCount: typeof raw.userCount === "number" ? raw.userCount : Number(raw.userCount ?? 0) || 0,
    permalink: String(raw.permalink ?? ""),
    lastSeen: String(raw.lastSeen ?? ""),
    firstSeen: String(raw.firstSeen ?? ""),
    level: String(raw.level ?? "error"),
  };
}

export async function fetchTopSentryIssues(opts: {
  org: string;
  project: string;
  token: string;
  limit?: number;
}): Promise<SentryIssueSummary[]> {
  const limit = opts.limit ?? SENTRY_ISSUES_LIMIT;
  const url = new URL(
    `${SENTRY_API}/projects/${encodeURIComponent(opts.org)}/${encodeURIComponent(opts.project)}/issues/`,
  );
  url.searchParams.set("query", "is:unresolved");
  url.searchParams.set("sort", "freq");
  url.searchParams.set("limit", String(limit));

  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${opts.token}`,
      Accept: "application/json",
    },
  });
  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new Error(`Sentry issues API ${response.status}: ${body.slice(0, 200) || response.statusText}`);
  }
  const payload = (await response.json()) as unknown;
  if (!Array.isArray(payload)) {
    throw new Error("Sentry issues API returned a non-array payload.");
  }
  return payload.map((row) => normalizeSentryIssue(row as Record<string, unknown>));
}

/** Deterministic fallback when no LLM key is configured or the call fails. */
export function formatIssuesFallback(issues: SentryIssueSummary[]): string {
  if (issues.length === 0) return "No unresolved Sentry issues in the top set.";
  const lines = issues.map((issue, index) => {
    const users = issue.userCount > 0 ? `, ${issue.userCount} users` : "";
    const link = issue.permalink ? ` — ${issue.permalink}` : "";
    return `${index + 1}. [${issue.shortId}] ${issue.title} (${issue.count} events${users})${link}`;
  });
  return ["Top unresolved Sentry issues:", ...lines].join("\n");
}

export async function summarizeIssuesWithLlm(issues: SentryIssueSummary[]): Promise<string> {
  const fallback = formatIssuesFallback(issues);
  const key = sharedProviderKeys()[0];
  if (!key || issues.length === 0) return fallback;

  const listing = issues
    .map(
      (issue, index) =>
        `${index + 1}. ${issue.shortId}: ${issue.title}\n` +
        `   culprit=${issue.culprit || "—"}; events=${issue.count}; users=${issue.userCount}; ` +
        `level=${issue.level}; lastSeen=${issue.lastSeen}; url=${issue.permalink || "—"}`,
    )
    .join("\n");

  try {
    const reply = await chatUntilAnswered({
      key,
      model: key.provider === "openrouter" ? OPENROUTER_FREE_MODEL : "claude-sonnet-4-5",
      system:
        "You are an SRE writing a short daily ops digest for debate-ai.com. " +
        "Summarize the top Sentry issues in under 180 words: group related failures, " +
        "call out blast radius (events/users), and suggest the first triage step. " +
        "Do not invent stack frames or files that are not in the input. Plain text only.",
      messages: [{ role: "user", content: `Top unresolved issues:\n${listing}` }],
      maxTokens: 500,
      temperature: 0.2,
    });
    const text = reply.text.trim();
    return text || fallback;
  } catch (error) {
    console.error("Sentry daily report LLM summarize failed:", describeError(error), error);
    return fallback;
  }
}

/** Full Markdown document written to R2 (dated + latest). */
export function buildReportMarkdown(opts: {
  org: string;
  project: string;
  issues: SentryIssueSummary[];
  summary: string;
  generatedAt: Date;
}): string {
  const day = reportDayStamp(opts.generatedAt);
  const issueRows = opts.issues
    .map((issue) => {
      const link = issue.permalink ? `[${issue.shortId}](${issue.permalink})` : issue.shortId;
      return `| ${link} | ${escapeMdCell(issue.title)} | ${issue.count} | ${issue.userCount} | ${issue.level} | ${issue.lastSeen} |`;
    })
    .join("\n");

  return [
    `# Sentry daily report — ${day}`,
    "",
    `- **Project:** \`${opts.org}/${opts.project}\``,
    `- **Generated (UTC):** ${opts.generatedAt.toISOString()}`,
    `- **Top unresolved:** ${opts.issues.length}`,
    "",
    "## Summary",
    "",
    opts.summary.trim(),
    "",
    "## Issues",
    "",
    "| Id | Title | Events | Users | Level | Last seen |",
    "| --- | --- | ---: | ---: | --- | --- |",
    issueRows || "| — | No issues | — | — | — | — |",
    "",
  ].join("\n");
}

function escapeMdCell(value: string): string {
  return value.replaceAll("|", "\\|").replaceAll("\n", " ");
}

export async function writeReportMarkdown(markdown: string, dayKey: string): Promise<string[]> {
  const bucket = getSentryReportBucket();
  if (!bucket) {
    throw new Error("No R2 bucket bound as DB_BACKUPS — cannot store the Sentry daily report.");
  }
  if (!isSentryReportKey(dayKey) || !isSentryReportKey(SENTRY_REPORT_LATEST_KEY)) {
    throw new Error(`Refusing to write non-report key: ${dayKey}`);
  }
  const options = {
    httpMetadata: { contentType: "text/markdown; charset=utf-8" },
    customMetadata: { kind: "sentry-daily-report" },
  };
  await bucket.put(dayKey, markdown, options);
  await bucket.put(SENTRY_REPORT_LATEST_KEY, markdown, options);
  return [dayKey, SENTRY_REPORT_LATEST_KEY];
}

function defaultEmailTransport(): Transport | null {
  const key = resolveResendKey()?.key;
  if (key) return resendTransport(key);
  const binding = getCloudflareEmailBinding();
  return binding ? cloudflareTransport(binding) : null;
}

export async function sendReportEmail(to: string, subject: string, text: string): Promise<void> {
  const transport = defaultEmailTransport();
  if (!transport) {
    throw new Error("No email provider configured (RESEND_API_KEY or EMAIL binding).");
  }
  const html = `<pre style="font-family:ui-monospace,monospace;white-space:pre-wrap">${escapeHtml(text)}</pre>`;
  const [result] = await transport([
    {
      from: defaultFrom(),
      to,
      subject,
      html,
      text,
      headers: {},
    },
  ]);
  if (!result?.ok) {
    throw new Error(result?.error || "Email send failed.");
  }
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/**
 * One daily pass. Never throws — failures become `{ status: "failed" }` so the
 * Worker scheduled handler does not surface a cron exception for a digest miss.
 */
export async function runDailySentryReport(deps: DailyReportDeps = {}): Promise<DailyReportResult> {
  const env = readReportEnv(deps);
  if (!env.authToken || !env.org || !env.project) {
    return {
      status: "skipped-unconfigured",
      issueCount: 0,
      summary: "",
      error:
        "Set Worker secrets SENTRY_AUTH_TOKEN, SENTRY_ORG, and SENTRY_PROJECT to enable the daily report.",
    };
  }

  try {
    const fetchIssues = deps.fetchIssues ?? fetchTopSentryIssues;
    const issues = await fetchIssues({
      org: env.org,
      project: env.project,
      token: env.authToken,
      limit: SENTRY_ISSUES_LIMIT,
    });
    if (issues.length === 0) {
      return { status: "skipped-no-issues", issueCount: 0, summary: "No unresolved issues." };
    }

    const now = (deps.now ?? (() => new Date()))();
    const summarize = deps.summarize ?? summarizeIssuesWithLlm;
    const summary = await summarize(issues);
    const markdown = buildReportMarkdown({
      org: env.org,
      project: env.project,
      issues,
      summary,
      generatedAt: now,
    });
    const dayKey = reportDayKey(now);

    const writeReport = deps.writeReport ?? writeReportMarkdown;
    const reportKeys = await writeReport(markdown, dayKey);

    const result: DailyReportResult = {
      status: "written",
      issueCount: issues.length,
      summary,
      markdown,
      reportKeys,
    };

    const reportEmail = env.reportEmail;
    if (reportEmail && (deps.sendEmail || defaultEmailTransport())) {
      try {
        await (deps.sendEmail ?? sendReportEmail)(
          reportEmail,
          `[Debate AI] Sentry daily — ${issues.length} issues (${reportDayStamp(now)})`,
          markdown,
        );
        result.email = { ok: true };
        result.status = "sent";
      } catch (error) {
        result.email = { ok: false, error: describeError(error) };
        // Markdown is already durable; email failure does not fail the whole run.
      }
    }

    return result;
  } catch (error) {
    return {
      status: "failed",
      issueCount: 0,
      summary: "",
      error: describeError(error),
    };
  }
}
