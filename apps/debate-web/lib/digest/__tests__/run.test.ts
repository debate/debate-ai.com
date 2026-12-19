/**
 * @fileoverview The digest end to end against an in-memory database, with a
 * fake renderer and a fake mail transport: nothing here can reach a mailbox.
 * What is checked: sending is off by default, only verified and opted-in
 * accounts are mailed, an empty digest is skipped, a run is idempotent within
 * the month window, a test send goes to the chosen addresses only, and the real
 * queries find what was added since the last send.
 */
import { drizzle } from "drizzle-orm/libsql";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { DigestEmailProps } from "@debate-ai/emails";
import * as schema from "@/lib/database/schema";
import { freshSchemaClient } from "@/lib/database/__tests__/schema-sql";
import { UNSUBSCRIBE_URL_PLACEHOLDER } from "@/lib/emails/unsubscribe";
import { unsubscribeEmail } from "@/lib/emails/unsubscribe";
import { DAY_MS } from "../build";
import { collectNewFiles, collectNewVideos } from "../collect";
import { listDigestRecipients } from "../recipients";
import { previewDigest, runMonthlyDigest, sendTestDigest, type DigestCollectors, type DigestDeps } from "../run";
import { claimDigestSend, getDigestState, setDigestEnabled } from "../state";
import { resetDigestTables } from "../tables";

type Db = DigestDeps["db"];
let db: Db;

const NOW = Date.UTC(2026, 11, 1, 15);
const sent: Array<{ to: string; subject: string; html: string; headers: Record<string, string> }> = [];
let failSends = false;

const transport = {
  provider: "resend" as const,
  transport: async (messages: Array<{ to: string; subject: string; html: string; headers: Record<string, string> }>) => {
    return messages.map((message) => {
      if (failSends) return { ok: false, error: "provider down" };
      sent.push(message);
      return { ok: true, id: `id-${sent.length}` };
    });
  },
};

const renderCalls: DigestEmailProps[] = [];
const render: DigestDeps["render"] = async (props) => {
  renderCalls.push(props);
  const rounds = props.formats?.reduce((n, format) => n + (format.rounds?.length ?? 0), 0) ?? 0;
  return {
    subject: `Digest ${props.periodLabel}`,
    html: `<p>${rounds} rounds</p><a href="${UNSUBSCRIBE_URL_PLACEHOLDER}">Unsubscribe</a>`,
    text: "digest text",
  };
};

const withNewVideo: DigestCollectors = {
  files: async () => [],
  videos: async () => [
    {
      videoId: "v1",
      title: "A new round",
      path: "/videos/v1",
      publishedMs: NOW - DAY_MS,
      isRound: true,
      formatId: "policy",
      viewCount: 10,
      isTopPick: false,
    },
  ],
};
const withNothing: DigestCollectors = { files: async () => [], videos: async () => [] };

const deps = (collectors: DigestCollectors, now = NOW): DigestDeps => ({
  db,
  render,
  origin: "https://staging.example.com",
  now: () => now,
  collectors,
  transport,
});

async function addUser(id: string, fields: Partial<typeof schema.user.$inferInsert> = {}, preferences?: string) {
  const at = new Date(NOW);
  await db.insert(schema.user).values({
    id,
    name: id,
    email: `${id}@example.com`,
    emailVerified: true,
    createdAt: at,
    updatedAt: at,
    ...fields,
  });
  if (preferences) await db.insert(schema.userSettings).values({ userId: id, notificationPreferences: preferences });
}

beforeEach(async () => {
  db = drizzle(await freshSchemaClient(), { schema }) as unknown as Db;
  resetDigestTables();
  sent.length = 0;
  renderCalls.length = 0;
  failSends = false;
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("digest recipients", () => {
  it("includes only verified, real, not-banned accounts that kept the Digest emails switch on", async () => {
    await addUser("ok");
    await addUser("also-ok", {}, JSON.stringify({ rankings: { emails: false } }));
    await addUser("unverified", { emailVerified: false });
    await addUser("anonymous", { isAnonymous: true });
    await addUser("banned", { banned: true });
    await addUser("opted-out", {}, JSON.stringify({ digest: { emails: false } }));
    await addUser("unsubscribed");
    await unsubscribeEmail(db as never, "unsubscribed@example.com");

    expect((await listDigestRecipients(db)).sort()).toEqual(["also-ok@example.com", "ok@example.com"]);
  });
});

describe("scheduled run", () => {
  beforeEach(async () => {
    await addUser("a");
    await addUser("b");
    await addUser("c", { emailVerified: false });
    await addUser("d", {}, JSON.stringify({ digest: { emails: false } }));
  });

  it("sends nothing while sending is off, which is the default", async () => {
    expect((await getDigestState(db)).enabled).toBe(false);
    expect(await runMonthlyDigest(deps(withNewVideo))).toEqual({ status: "off" });
    expect(sent).toHaveLength(0);
    expect(renderCalls).toHaveLength(0);
  });

  it("mails each eligible account once and records the send", async () => {
    await setDigestEnabled(db, true, "admin@example.com", NOW - 1000);
    const outcome = await runMonthlyDigest(deps(withNewVideo));
    expect(outcome).toEqual({ status: "sent", sent: 2, failed: 0, skipped: 0 });
    expect(sent.map((message) => message.to).sort()).toEqual(["a@example.com", "b@example.com"]);
    expect(sent[0].html).not.toContain(UNSUBSCRIBE_URL_PLACEHOLDER);
    expect(sent[0].headers["List-Unsubscribe"]).toContain("https://staging.example.com");
    expect(renderCalls[0]).toMatchObject({
      baseUrl: "https://staging.example.com",
      formats: [{ id: "policy", rounds: [{ title: "A new round", href: "/videos/v1" }], files: [] }],
    });

    const state = await getDigestState(db);
    expect(state).toMatchObject({ enabled: true, lastSentAt: NOW, lastRunAt: NOW, lastStatus: "sent", lastRecipientCount: 2 });

    expect(await runMonthlyDigest(deps(withNewVideo, NOW + 3 * DAY_MS))).toEqual({ status: "not-due" });
    expect(sent).toHaveLength(2);
  });

  it("sends again after a month, covering only what is newer than the last send", async () => {
    await setDigestEnabled(db, true, null);
    await runMonthlyDigest(deps(withNewVideo));
    const later = NOW + 30 * DAY_MS;
    const seenSince: number[] = [];
    const next: DigestCollectors = {
      ...withNewVideo,
      videos: async (_db, since) => {
        seenSince.push(since);
        return [
          {
            videoId: "v2",
            title: "Newer",
            path: "/videos/v2",
            publishedMs: later - DAY_MS,
            isRound: true,
            formatId: "policy",
            viewCount: 20,
          },
        ];
      },
    };
    expect(await runMonthlyDigest(deps(next, later))).toMatchObject({ status: "sent", sent: 2 });
    expect(seenSince).toEqual([NOW]);
    expect((await getDigestState(db)).lastSentAt).toBe(later);
  });

  it("skips the send, and keeps the last-sent time, when nothing is new", async () => {
    await setDigestEnabled(db, true, null);
    expect(await runMonthlyDigest(deps(withNothing))).toEqual({ status: "nothing-new" });
    expect(sent).toHaveLength(0);
    expect(await getDigestState(db)).toMatchObject({ lastSentAt: null, lastStatus: "skipped: nothing new" });
  });

  it("lets only one of two overlapping runs send", async () => {
    await setDigestEnabled(db, true, null);
    const outcomes = await Promise.all([runMonthlyDigest(deps(withNewVideo)), runMonthlyDigest(deps(withNewVideo))]);
    expect(outcomes.map((outcome) => outcome.status).sort()).toEqual(["already-claimed", "sent"]);
    expect(sent).toHaveLength(2);
    expect(await claimDigestSend(db, null, NOW)).toBe(false);
  });

  it("gives the send back when the provider delivers nothing, so the next tick retries", async () => {
    await setDigestEnabled(db, true, null);
    failSends = true;
    expect(await runMonthlyDigest(deps(withNewVideo))).toEqual({ status: "failed", error: "provider down" });
    expect(await getDigestState(db)).toMatchObject({ lastSentAt: null, lastStatus: "failed: provider down" });
    failSends = false;
    expect(await runMonthlyDigest(deps(withNewVideo, NOW + DAY_MS))).toMatchObject({ status: "sent", sent: 2 });
  });

  it("does nothing without a mail provider or without eligible recipients", async () => {
    await setDigestEnabled(db, true, null);
    expect(await runMonthlyDigest({ ...deps(withNewVideo), transport: null })).toEqual({ status: "no-provider" });
    await db.delete(schema.user);
    expect(await runMonthlyDigest(deps(withNewVideo))).toEqual({ status: "no-recipients" });
    expect((await getDigestState(db)).lastSentAt).toBeNull();
    expect(sent).toHaveLength(0);
  });
});

describe("preview and test send", () => {
  beforeEach(async () => {
    await addUser("a");
  });

  it("previews the next digest and the schedule without sending", async () => {
    const preview = await previewDigest(deps(withNewVideo));
    expect(preview.state.enabled).toBe(false);
    expect(preview.content?.totals.rounds).toBe(1);
    expect(preview.content?.totals.files).toBe(0);
    expect(preview.rendered?.html).toContain("1 rounds");
    expect(preview.nextSendAt).toBe(NOW);
    expect(sent).toHaveLength(0);
    expect((await previewDigest(deps(withNothing))).rendered).toBeNull();
  });

  it("sends a test to the chosen addresses only, even while scheduled sending is off, and never moves the last send", async () => {
    expect(await sendTestDigest(deps(withNewVideo), ["admin@example.com", "other@example.com"])).toEqual({
      ok: true,
      to: ["admin@example.com", "other@example.com"],
      sent: 2,
      failed: 0,
    });
    expect(sent.map((message) => message.to)).toEqual(["admin@example.com", "other@example.com"]);
    expect(sent[0].subject).toBe("[Test] Digest Nov 1 – Dec 1");
    expect(await getDigestState(db)).toMatchObject({ enabled: false, lastSentAt: null });
  });

  it("reports an empty digest, a missing provider and a provider failure", async () => {
    expect(await sendTestDigest(deps(withNothing), ["admin@example.com"])).toMatchObject({ ok: false, reason: "nothing-new" });
    expect(await sendTestDigest({ ...deps(withNewVideo), transport: null }, ["admin@example.com"])).toMatchObject({ ok: false, reason: "no-provider" });
    expect(await sendTestDigest(deps(withNewVideo), [])).toMatchObject({ ok: false, reason: "no-recipients" });
    failSends = true;
    expect(await sendTestDigest(deps(withNewVideo), ["admin@example.com"])).toEqual({ ok: false, reason: "failed", message: "provider down" });
    expect(sent).toHaveLength(0);
  });
});

describe("collectors", () => {
  const at = (ms: number) => new Date(ms);

  it("finds published files created since the last send, with their site paths and format", async () => {
    const insert = (values: Partial<typeof schema.topicStarterItems.$inferInsert> & { title: string }) =>
      db.insert(schema.topicStarterItems).values({ topicCode: "vcx27", ...values }).returning({ id: schema.topicStarterItems.id });
    const [{ id: folderId }] = await insert({ title: "Aff", isFolder: true, createdAt: at(NOW - 90 * DAY_MS) });
    const [{ id: fresh }] = await insert({ title: "Tax Reform.docx", parentId: folderId, createdAt: at(NOW - 2 * DAY_MS), quoteCount: 42 });
    await insert({ title: "Old file", parentId: folderId, createdAt: at(NOW - 40 * DAY_MS) });
    await insert({ title: "Draft file", parentId: folderId, published: false, createdAt: at(NOW - DAY_MS) });

    const files = await collectNewFiles(db, NOW - 30 * DAY_MS);
    expect(files).toHaveLength(1);
    expect(files[0]).toMatchObject({ id: fresh, title: "Tax Reform", path: "/vcx27/aff/tax-reform", formatId: "policy" });
    expect(files[0].detail).toContain("42 cards");
  });

  it("finds available round videos published since the last send, with format and views", async () => {
    const row = (videoId: string, publishedMs: number, style: number | null, availability = "available", viewCount = 0) => ({
      videoId,
      source: "youtube" as const,
      title: videoId,
      publishedMs,
      availability,
      channel: "Debate Channel",
      computedTitle: `Title of ${videoId}`,
      style,
      viewCount,
      isTopPick: false,
    });
    await db.insert(schema.videos).values([
      row("policy-new", NOW - 2 * DAY_MS, 1, "available", 50),
      row("lecture-new", NOW - DAY_MS, null),
      row("too-old", NOW - 40 * DAY_MS, 1),
      row("unavailable", NOW - DAY_MS, 1, "unavailable"),
      row("pf-new", NOW - 3 * DAY_MS, 2, "available", 200),
    ]);

    const found = await collectNewVideos(db, NOW - 30 * DAY_MS);
    expect(found.map((video) => video.videoId)).toEqual(["pf-new", "policy-new"]);
    expect(found[0]).toMatchObject({ title: "Title of pf-new", isRound: true, formatId: "pf", viewCount: 200 });
    expect(found[1]).toMatchObject({ isRound: true, formatId: "policy", viewCount: 50 });
    expect(found[0].path).toContain("/videos");
  });
});
