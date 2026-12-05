/**
 * @fileoverview The weekly digest end to end: build it, preview it, send a
 * test to chosen addresses, and the scheduled run the Worker's cron calls.
 *
 * Everything that touches the outside world is a dependency (`DigestDeps`), so
 * tests drive the whole flow with an in-memory database, a fake renderer and a
 * fake transport and never send mail.
 *
 * The scheduled run sends only when all of these hold: sending was turned on
 * by an admin (off by default), a week has passed since the last send,
 * something new was published, a mail provider is configured and at least one
 * account is eligible (`recipients.ts`). A run that does not send leaves the
 * last-sent time alone, so the items it skipped roll into the next digest.
 */

import type { DigestEmailProps, RenderedEmail } from "@debate-ai/emails";
import { batchSizeFor, chunk, tallyResults, type EmailProvider, type SendResult } from "@/lib/emails/bulk";
import { cloudflareTransport, deliverBatch, getCloudflareEmailBinding, resendTransport, type Transport } from "@/lib/emails/campaign";
import { resolveResendKey } from "@/lib/emails/settings";
import type { Database } from "@/lib/emails/tables";
import { siteOrigin } from "@/lib/seo/site-url";
import { buildDigest, digestSince } from "./build";
import { collectNewDrills, collectNewFiles, collectNewVideos } from "./collect";
import { listDigestRecipients } from "./recipients";
import { isDigestDue, nextScheduledSend } from "./schedule";
import { claimDigestSend, getDigestState, recordDigestRun, releaseDigestClaim, type DigestState } from "./state";
import type { DigestContent, DigestDrillCandidate, DigestFileCandidate, DigestVideoCandidate } from "./types";

export interface DigestCollectors {
  files: (db: Database, sinceMs: number) => Promise<DigestFileCandidate[]>;
  videos: (db: Database, sinceMs: number) => Promise<DigestVideoCandidate[]>;
  drills: (videos: readonly DigestVideoCandidate[]) => DigestDrillCandidate[];
}

const defaultCollectors: DigestCollectors = { files: collectNewFiles, videos: collectNewVideos, drills: collectNewDrills };

export interface DigestTransport {
  provider: EmailProvider;
  transport: Transport;
}

/** Resend when a key is set, else the Worker's `EMAIL` binding, else none. */
export function defaultDigestTransport(): DigestTransport | null {
  const key = resolveResendKey()?.key;
  if (key) return { provider: "resend", transport: resendTransport(key) };
  const binding = getCloudflareEmailBinding();
  return binding ? { provider: "cloudflare", transport: cloudflareTransport(binding) } : null;
}

export interface DigestDeps {
  db: Database;
  /** Renders the digest template; the Worker's rsc environment must go through `lib/emails/render`. */
  render: (props: DigestEmailProps) => Promise<RenderedEmail>;
  origin?: string;
  now?: () => number;
  collectors?: DigestCollectors;
  /** Defaults to Resend or the `EMAIL` binding, whichever is configured. */
  transport?: DigestTransport | null;
}

/** What the next digest would contain, or `null` when nothing is new. */
export async function loadDigestContent(deps: DigestDeps, lastSentAtMs: number | null): Promise<DigestContent | null> {
  const nowMs = (deps.now ?? Date.now)();
  const collectors = deps.collectors ?? defaultCollectors;
  const sinceMs = digestSince(lastSentAtMs, nowMs);
  const [files, videos] = await Promise.all([collectors.files(deps.db, sinceMs), collectors.videos(deps.db, sinceMs)]);
  return buildDigest({ files, videos, drills: collectors.drills(videos), lastSentAtMs, nowMs });
}

export async function renderDigest(deps: DigestDeps, content: DigestContent): Promise<RenderedEmail> {
  return deps.render({
    baseUrl: deps.origin ?? siteOrigin(),
    periodLabel: content.periodLabel,
    files: content.files,
    videos: content.videos,
    rounds: content.rounds,
    drills: content.drills,
  });
}

export interface DigestPreview {
  state: DigestState;
  nextSendAt: number;
  /** `null` when nothing is new, in which case a scheduled run would skip. */
  content: DigestContent | null;
  rendered: RenderedEmail | null;
}

export async function previewDigest(deps: DigestDeps): Promise<DigestPreview> {
  const nowMs = (deps.now ?? Date.now)();
  const state = await getDigestState(deps.db);
  const content = await loadDigestContent(deps, state.lastSentAt);
  return {
    state,
    nextSendAt: nextScheduledSend(state.lastSentAt, nowMs),
    content,
    rendered: content ? await renderDigest(deps, content) : null,
  };
}

export type TestSendOutcome =
  | { ok: true; to: string[]; sent: number; failed: number }
  | { ok: false; reason: "nothing-new" | "no-provider" | "no-recipients" | "failed"; message: string };

/**
 * Sends the current digest to the given addresses and nobody else. It does
 * not touch the last-sent time and ignores whether scheduled sending is on.
 * Subjects are prefixed with `[Test]` so they are easy to spot in the inbox.
 */
export async function sendTestDigest(deps: DigestDeps, recipients: readonly string[]): Promise<TestSendOutcome> {
  const addresses = [...new Set(recipients.map((email) => email.trim()).filter(Boolean))];
  if (addresses.length === 0) {
    return { ok: false, reason: "no-recipients", message: "Select at least one recipient." };
  }
  const state = await getDigestState(deps.db);
  const content = await loadDigestContent(deps, state.lastSentAt);
  if (!content) return { ok: false, reason: "nothing-new", message: "Nothing new to put in a digest right now." };
  const sender = deps.transport === undefined ? defaultDigestTransport() : deps.transport;
  if (!sender) return { ok: false, reason: "no-provider", message: "No email provider is configured, so no email can be sent." };
  const rendered = await renderDigest(deps, content);
  const results: SendResult[] = [];
  for (const group of chunk(addresses, batchSizeFor(sender.provider))) {
    results.push(
      ...(await deliverBatch({
        recipients: group,
        rendered: { ...rendered, subject: `[Test] ${rendered.subject}` },
        origin: deps.origin ?? siteOrigin(),
        transport: sender.transport,
      })),
    );
  }
  const totals = tallyResults(results);
  if (totals.sent === 0) {
    return {
      ok: false,
      reason: "failed",
      message: results.find((result) => result.status === "failed")?.error || "The provider refused the email.",
    };
  }
  return { ok: true, to: addresses, sent: totals.sent, failed: totals.failed };
}

export type DigestRunOutcome =
  | { status: "off" | "not-due" | "already-claimed" | "nothing-new" | "no-provider" | "no-recipients" }
  | { status: "sent"; sent: number; failed: number; skipped: number }
  | { status: "failed"; error: string };

/** The scheduled run (`DIGEST_CRON`). Safe to call on every tick. */
export async function runWeeklyDigest(deps: DigestDeps): Promise<DigestRunOutcome> {
  const nowMs = (deps.now ?? Date.now)();
  const state = await getDigestState(deps.db);
  if (!state.enabled) return { status: "off" };
  if (!isDigestDue(state.lastSentAt, nowMs)) return { status: "not-due" };

  const finish = async <T extends DigestRunOutcome>(outcome: T, label: string, recipients: number | null = null): Promise<T> => {
    await recordDigestRun(deps.db, { status: label, recipientCount: recipients, nowMs });
    return outcome;
  };

  const content = await loadDigestContent(deps, state.lastSentAt);
  if (!content) return finish({ status: "nothing-new" }, "skipped: nothing new");
  const sender = deps.transport === undefined ? defaultDigestTransport() : deps.transport;
  if (!sender) return finish({ status: "no-provider" }, "skipped: no email provider configured");

  if (!(await claimDigestSend(deps.db, state.lastSentAt, nowMs))) return { status: "already-claimed" };
  try {
    const recipients = await listDigestRecipients(deps.db);
    if (recipients.length === 0) {
      await releaseDigestClaim(deps.db, nowMs, state.lastSentAt);
      return finish({ status: "no-recipients" }, "skipped: no eligible recipients", 0);
    }
    const rendered = await renderDigest(deps, content);
    const results: SendResult[] = [];
    for (const group of chunk(recipients, batchSizeFor(sender.provider))) {
      results.push(...(await deliverBatch({ recipients: group, rendered, origin: deps.origin ?? siteOrigin(), transport: sender.transport })));
    }
    const totals = tallyResults(results);
    if (totals.sent === 0) {
      await releaseDigestClaim(deps.db, nowMs, state.lastSentAt);
      const error = results.find((result) => result.status === "failed")?.error ?? "No email was delivered.";
      return finish({ status: "failed", error }, `failed: ${error}`, 0);
    }
    return finish(
      { status: "sent", ...totals },
      totals.failed > 0 ? `sent (${totals.failed} failed)` : "sent",
      totals.sent,
    );
  } catch (caught) {
    await releaseDigestClaim(deps.db, nowMs, state.lastSentAt).catch(() => {});
    const error = (caught as Error)?.message ?? String(caught);
    return finish({ status: "failed", error }, `failed: ${error}`);
  }
}

/** @deprecated Use `runWeeklyDigest`. Kept so older imports keep compiling during the rename. */
export const runBiweeklyDigest = runWeeklyDigest;
