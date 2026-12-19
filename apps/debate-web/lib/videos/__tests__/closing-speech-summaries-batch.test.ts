/**
 * @fileoverview The admin "Detect & summarize last two" batch against SQLite.
 * Captions / documents / model are stubbed; under test: newest-first keyset,
 * skip when already done, limit + resume cursor, and options passed into
 * precomputeWatchAi (last two, summaries only).
 */

import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { freshSchemaDb } from "@/lib/database/__tests__/schema-sql";
import * as schema from "@/lib/database/schema";
import { CLOSING_SUMMARY_SPEECH_COUNT } from "@debate-ai/videos/src/lib/watch-ai-precompute";

type Db = Awaited<ReturnType<typeof freshSchemaDb>>;

let db: Db;
const env: Record<string, string | undefined> = {};
const model = vi.hoisted(() => ({
  runs: [] as Array<{ videoId: string; options: unknown }>,
  needed: {} as Record<string, boolean>,
  results: {} as Record<string, { status: "done" | "skipped" | "failed"; summaries: string[]; detected: boolean }>,
}));

vi.mock("@/lib/env", () => ({ getEnv: (key: string) => env[key] }));
vi.mock("@/lib/videos/video-content", () => ({
  getVideoDocuments: async () => [],
}));
vi.mock("@/lib/video-ai-results/queries", async (importActual) => {
  const actual = await importActual<typeof import("@/lib/video-ai-results/queries")>();
  return {
    ...actual,
    loadSharedVideoAi: async () => ({
      segmentation: null,
      starts: {},
      summaries: {},
      outcomes: {},
      flowChart: null,
    }),
  };
});
vi.mock("@/lib/videos/speech-analysis", () => ({
  loadCaptions: async () => [{ text: "hello", start: 0, duration: 1 }],
}));
vi.mock("@/lib/videos/transcript-scraper", () => ({
  callModel: async () => "- outline",
}));
vi.mock("@debate-ai/videos/src/lib/watch-ai-precompute", async (importActual) => {
  const actual = await importActual<typeof import("@debate-ai/videos/src/lib/watch-ai-precompute")>();
  return {
    ...actual,
    precomputeNeeded: (video: { videoId: string }) => model.needed[video.videoId] !== false,
    precomputeWatchAi: async (
      video: { videoId: string },
      _documents: unknown,
      _shared: unknown,
      _deps: unknown,
      options: unknown,
    ) => {
      model.runs.push({ videoId: video.videoId, options });
      const result = model.results[video.videoId] ?? {
        status: "done" as const,
        summaries: ["2NR", "2AR"],
        detected: true,
      };
      return {
        status: result.status,
        reason: result.status === "failed" ? "boom" : undefined,
        speeches: ["2NR", "2AR"],
        detected: result.detected,
        summaries: result.summaries,
        outcomes: [],
        errors: [],
      };
    },
  };
});

const batch = await import("@/lib/videos/closing-speech-summaries-batch");

const id = (n: number) => `video${String(n).padStart(6, "0")}`;
const ELEVEN = (n: number) => id(n).slice(0, 11);

async function addRound(videoId: string, publishedMs: number) {
  await db.insert(schema.videos).values({
    videoId,
    source: "rounds",
    title: `Round ${videoId}`,
    publishedMs,
    publishedAt: new Date(publishedMs).toISOString(),
    style: 1,
  });
}

const run = (options: { afterId?: string | null; limit?: number } = {}) =>
  batch.processClosingSpeechSummariesPage(
    db,
    { provider: "openrouter", key: "or-key", own: false },
    "admin",
    { afterId: options.afterId ?? null, limit: options.limit ?? 5 },
  );

beforeEach(async () => {
  db = await freshSchemaDb();
  for (const key of Object.keys(env)) delete env[key];
  env.OPENROUTER_API_KEY = "or-key";
  Object.assign(model, { runs: [], needed: {}, results: {} });
  const now = new Date();
  await db.insert(schema.user).values({
    id: "admin",
    name: "Admin",
    email: "admin@example.com",
    createdAt: now,
    updatedAt: now,
  });
});

describe("closing speech summaries options", () => {
  it("targets the last two closing speeches, summaries only", () => {
    expect(CLOSING_SUMMARY_SPEECH_COUNT).toBe(2);
    expect(batch.CLOSING_SUMMARY_OPTIONS).toEqual({ speechCount: 2, summariesOnly: true });
  });
});

describe("processClosingSpeechSummariesPage", () => {
  it("processes newest rounds first with last-two summary options", async () => {
    await addRound(ELEVEN(1), 100);
    await addRound(ELEVEN(2), 300);
    await addRound(ELEVEN(3), 200);

    const page = await run();
    expect(model.runs.map((run) => run.videoId)).toEqual([ELEVEN(2), ELEVEN(3), ELEVEN(1)]);
    expect(model.runs.every((run) => run.options)).toBeTruthy();
    expect(model.runs[0].options).toEqual({ speechCount: 2, summariesOnly: true });
    expect(page).toMatchObject({
      scanned: 3,
      processed: 3,
      skipped: 0,
      failed: 0,
      nextAfterId: ELEVEN(1),
      done: true,
    });
    expect(page.results[0]).toMatchObject({
      videoId: ELEVEN(2),
      status: "done",
      summaries: ["2NR", "2AR"],
      detected: true,
    });
  });

  it("skips rounds that do not need work, and respects the limit + cursor", async () => {
    await addRound(ELEVEN(1), 10);
    await addRound(ELEVEN(2), 20);
    await addRound(ELEVEN(3), 30);
    model.needed[ELEVEN(3)] = false;

    const first = await run({ limit: 1 });
    expect(first.processed).toBe(1);
    expect(first.skipped).toBe(1);
    expect(first.nextAfterId).toBe(ELEVEN(2));
    expect(first.done).toBe(false);
    expect(model.runs.map((run) => run.videoId)).toEqual([ELEVEN(2)]);

    const second = await run({ limit: 5, afterId: first.nextAfterId });
    expect(model.runs.map((run) => run.videoId)).toEqual([ELEVEN(2), ELEVEN(1)]);
    expect(second.done).toBe(true);
  });
});
