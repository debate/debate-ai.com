/**
 * @fileoverview Exercises `resyncYouTubeRounds` against a real in-memory SQLite
 * database with the YouTube API surface mocked out. Three behaviors are pinned:
 *
 * 1. The optional `publishedAfterDate` argument is forwarded to
 *    `getVideosForChannel` as the cutoff; when absent the module-level default
 *    (`channel-config.ts`) is used instead.
 * 2. On conflict (a video already in the queue from a prior scan), the upsert
 *    only refreshes `views` and `updatedAt` — never the parsed columns. A
 *    re-scan that re-walks the channel's full history therefore cannot
 *    silently overwrite existing queue data.
 * 3. The existing cross-channel + exclusion dedup still fires: a video ID that
 *    appears twice across channels is upserted once, and a video on the
 *    `youtube_video_exclusions` list never lands in the queue at all.
 */
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { eq, sql } from "drizzle-orm";
import path from "node:path";
import { describe, expect, it, vi, beforeEach } from "vitest";

import {
  MOCK_TRIAL_CHANNELS,
  MOCK_TRIAL_LECTURE_PLAYLISTS,
  MOCK_TRIAL_PLAYLISTS,
  MOCK_TRIAL_ROUND_PLAYLISTS,
  PARLI_CHANNELS,
  publishedAfter,
} from "@debate-ai/videos-admin/src/sync/youtube/channel-config";
import {
  getChannelId,
  getVideosForChannel,
  getVideosForPlaylist,
  fetchFullDescriptions,
} from "@debate-ai/videos-admin/src/sync/youtube/youtube-api";
import { getDBFromContext, getCorpusDBFromContext } from "../../database/context";
import * as schema from "../../database/schema";
import { applySchema } from "../../database/__tests__/schema-sql";
import {
  youtubeChannels,
  youtubeRoundVideos,
  youtubeSyncRuns,
  youtubeVideoExclusions,
  videos,
} from "../../database/schema";
import { resyncYouTubeRounds } from "../resync-rounds";
import { deleteQueuedRoundVideo, resetEnsuredVideoExclusionsTable } from "../video-exclusions";

vi.mock("@debate-ai/videos-admin/src/sync/youtube/youtube-api", () => ({
  getChannelId: vi.fn(),
  getVideosForChannel: vi.fn(),
  getVideosForPlaylist: vi.fn(),
  fetchFullDescriptions: vi.fn(),
  setYouTubeApiKey: vi.fn(),
}));

vi.mock("../../database/context", () => ({
  getDBFromContext: vi.fn(),
  getCorpusDBFromContext: vi.fn(),
  getCloudflareContext: vi.fn(),
  setCloudflareContext: vi.fn(),
  runWithContext: vi.fn(),
}));

async function freshClient() {
  const client = createClient({ url: ":memory:" });
  await applySchema(client);
  return client;
}

async function freshDb() {
  return drizzle(await freshClient(), { schema });
}

/** A video tuple matching the shape `getVideosForChannel` returns: [id, title, date, channel, views, desc]. */
const ROUND_TITLE = "2024 TOC Policy Finals -- Team A vs Team B";
const ROUND_DESC = "Affirmative win 2-1 for the affirmative team.";
const LECTURE_TITLE = "Michigan Debate: Intro to policy debate";

function videoEntry(
  id: string,
  title = ROUND_TITLE,
  date = "2024-09-01",
  channel = "ChannelAlpha",
  views = 100,
  desc = ROUND_DESC,
) {
  return [id, title, date, channel, views, desc];
}

const CHANNEL_IDS = { ChannelAlpha: "UC_alpha", ChannelBeta: "UC_beta" };

describe("resyncYouTubeRounds", () => {
  let db: ReturnType<typeof freshDb> extends Promise<infer T> ? T : never;

  beforeEach(async () => {
    vi.clearAllMocks();
    process.env.YOUTUBE_API_KEY = "test-key";

    db = await freshDb();
    vi.mocked(getDBFromContext).mockResolvedValue(db as any);
    vi.mocked(getCorpusDBFromContext).mockResolvedValue(db as any);

    // Replace seeded channels with test channels that already have a
    // channel_id, so the function's resolve-and-write-back path is a no-op
    // and we avoid the unique-index on channel_id.
    await db.delete(youtubeChannels);
    await db.insert(youtubeChannels).values([
      { name: "ChannelAlpha", enabled: true, channelId: "UC_alpha" },
      { name: "ChannelBeta", enabled: true, channelId: "UC_beta" },
    ]);

    // Default: return the pre-set channel id for each channel name so the
    // function skips the resolve-and-update step. Individual tests can
    // override getChannelId and getVideosForChannel as needed.
    vi.mocked(getChannelId).mockImplementation(async (name: string) =>
      CHANNEL_IDS[name as keyof typeof CHANNEL_IDS] ?? null,
    );
    vi.mocked(getVideosForChannel).mockResolvedValue([]);
    vi.mocked(getVideosForPlaylist).mockResolvedValue([]);
    vi.mocked(fetchFullDescriptions).mockResolvedValue({});
  });

  describe("cutoff date parameter", () => {
    it("forwards an explicit publishedAfterDate to getVideosForChannel", async () => {
      await resyncYouTubeRounds("admin@test.com", "2024-01-15");

      expect(getVideosForChannel).toHaveBeenCalledWith("UC_alpha", "ChannelAlpha", "2024-01-15");
      expect(getVideosForChannel).toHaveBeenCalledWith("UC_beta", "ChannelBeta", "2024-01-15");
    });

    it("uses the module-level default cutoff when no date is given", async () => {
      await resyncYouTubeRounds("admin@test.com");

      expect(getVideosForChannel).toHaveBeenCalledWith("UC_alpha", "ChannelAlpha", publishedAfter);
    });
  });

  describe("upsert does not override existing data", () => {
    it("preserves parsed fields when re-scanning an already-stored video", async () => {
      // Seed an existing queue entry with manually-corrected parsed fields.
      await db.insert(youtubeRoundVideos).values({
        id: "vid1",
        title: "Old Title",
        publishedAt: "2024-09-01",
        channel: "ChannelAlpha",
        views: 50,
        description: "Old description",
        style: 2,
        tournament: "Preserved Tournament",
        roundLevel: "Semifinals",
        aff: "Preserved Aff",
        neg: "Preserved Neg",
        winner: false,
        judgeDecision: "Preserved decision",
      });

      // The re-scan returns the same video ID with different data — if the
      // upsert overwrote everything, the parsed fields below would change.
      // Use ROUND_TITLE so the video still passes isRound() and gets upserted.
      vi.mocked(getVideosForChannel).mockResolvedValue([
        videoEntry("vid1", ROUND_TITLE, "2024-09-01", "ChannelAlpha", 250, ROUND_DESC),
      ]);

      const result = await resyncYouTubeRounds("admin@test.com");

      expect(result.success).toBe(true);
      const [row] = await db
        .select()
        .from(youtubeRoundVideos)
        .where(eq(youtubeRoundVideos.id, "vid1"));

      // Parsed fields preserved — the core guard against silent overrides.
      expect(row.title).toBe("Old Title");
      expect(row.description).toBe("Old description");
      expect(row.style).toBe(2);
      expect(row.tournament).toBe("Preserved Tournament");
      expect(row.roundLevel).toBe("Semifinals");
      expect(row.aff).toBe("Preserved Aff");
      expect(row.neg).toBe("Preserved Neg");
      expect(row.winner).toBe(false);
      expect(row.judgeDecision).toBe("Preserved decision");

      // views is the only field refreshed on conflict.
      expect(row.views).toBe(250);
    });

    it("does not override parsed fields when a video appears across multiple channels", async () => {
      await db.insert(youtubeRoundVideos).values({
        id: "shared1",
        title: "Original Title",
        publishedAt: "2024-09-01",
        channel: "ChannelAlpha",
        views: 50,
        description: "Original desc",
        style: 1,
        tournament: "Original Tournament",
        roundLevel: null,
        aff: "Team A",
        neg: "Team B",
        winner: null,
        judgeDecision: null,
      });

      vi.mocked(getVideosForChannel).mockImplementation(async (channelId: string) => [
        videoEntry("shared1", ROUND_TITLE, "2024-09-01", "SharedChannel", 999, ROUND_DESC),
      ]);

      await resyncYouTubeRounds("admin@test.com");

      const rows = await db
        .select()
        .from(youtubeRoundVideos)
        .where(eq(youtubeRoundVideos.id, "shared1"));
      expect(rows).toHaveLength(1);

      const [row] = rows;
      expect(row.title).toBe("Original Title");
      expect(row.tournament).toBe("Original Tournament");
      expect(row.aff).toBe("Team A");
      expect(row.views).toBe(999);
    });
  });

  describe("cross-channel dedup", () => {
    it("upserts a video that appears in two channels' results only once", async () => {
      vi.mocked(getVideosForChannel).mockImplementation(async (channelId: string) => [
        videoEntry("dup1", ROUND_TITLE, "2024-09-01", channelId, 100, ROUND_DESC),
      ]);

      await resyncYouTubeRounds("admin@test.com");

      const rows = await db
        .select()
        .from(youtubeRoundVideos)
        .where(eq(youtubeRoundVideos.id, "dup1"));
      expect(rows).toHaveLength(1);
    });
  });

  describe("exclusion list", () => {
    it("skips videos that are on the youtube_video_exclusions table", async () => {
      await db.insert(youtubeVideoExclusions).values({ videoId: "excluded1" });

      vi.mocked(getVideosForChannel).mockResolvedValue([
        videoEntry("excluded1"),
        videoEntry("kept1"),
      ]);

      await resyncYouTubeRounds("admin@test.com");

      const excluded = await db
        .select()
        .from(youtubeRoundVideos)
        .where(eq(youtubeRoundVideos.id, "excluded1"));
      expect(excluded).toHaveLength(0);

      const kept = await db
        .select()
        .from(youtubeRoundVideos)
        .where(eq(youtubeRoundVideos.id, "kept1"));
      expect(kept).toHaveLength(1);
    });

    it("never re-queues a video staff deleted from the queue", async () => {
      vi.mocked(getVideosForChannel).mockResolvedValue([videoEntry("deleted1"), videoEntry("kept1")]);
      await resyncYouTubeRounds("admin@test.com");
      expect((await db.select().from(youtubeRoundVideos)).map((row) => row.id).sort()).toEqual([
        "deleted1",
        "kept1",
      ]);

      await deleteQueuedRoundVideo(db, "deleted1", "admin@test.com");
      await resyncYouTubeRounds("admin@test.com");

      expect((await db.select().from(youtubeRoundVideos)).map((row) => row.id)).toEqual(["kept1"]);
      const [exclusion] = await db
        .select()
        .from(youtubeVideoExclusions)
        .where(eq(youtubeVideoExclusions.videoId, "deleted1"));
      expect(exclusion?.deletedBy).toBe("admin@test.com");
    });

    it("creates the exclusions table when the database lacks it", async () => {
      await db.run(sql.raw('DROP TABLE "youtube_video_exclusions"'));
      resetEnsuredVideoExclusionsTable();
      vi.mocked(getVideosForChannel).mockResolvedValue([videoEntry("vid1")]);

      await deleteQueuedRoundVideo(db, "gone1", null);
      await resyncYouTubeRounds("admin@test.com");

      expect((await db.select().from(youtubeVideoExclusions)).map((row) => row.videoId)).toEqual(["gone1"]);
      expect((await db.select().from(youtubeRoundVideos)).map((row) => row.id)).toEqual(["vid1"]);
    });
  });

  describe("run tracking", () => {
    it("records a success run with channelsSynced and videosUpserted", async () => {
      vi.mocked(getVideosForChannel).mockResolvedValue([videoEntry("vid1")]);

      const result = await resyncYouTubeRounds("admin@test.com");

      expect(result).toEqual({
        success: true,
        runId: expect.any(Number),
        channelsSynced: 2,
        videosFetched: 2,
        videosUpserted: 1,
        roundsUpserted: 1,
        lecturesUpserted: 0,
      });

      const [run] = await db
        .select()
        .from(youtubeSyncRuns)
        .where(eq(youtubeSyncRuns.id, result.runId));
      expect(run.status).toBe("success");
      expect(run.channelsSynced).toBe(2);
      expect(run.videosFetched).toBe(2);
      expect(run.videosUpserted).toBe(1);
    });
  });

  describe("lecture classification", () => {
    it("queues non-round videos as lectures with a category", async () => {
      vi.mocked(getVideosForChannel).mockResolvedValue([
        videoEntry("lec1", LECTURE_TITLE, "2024-09-03", "ChannelAlpha", 50, "An intro to debate."),
      ]);

      const result = await resyncYouTubeRounds("admin@test.com");

      expect(result.success).toBe(true);
      expect(result.roundsUpserted).toBe(0);
      expect(result.lecturesUpserted).toBe(1);

      const [row] = await db.select().from(youtubeRoundVideos).where(eq(youtubeRoundVideos.id, "lec1"));
      expect(row.style).toBeNull();
      // LECTURE_TITLE is a true beginner overview, so Novice wins.
      expect(row.category).toBe("Novice & Introductory");
      expect(row.tournament).toBeNull();
    });
  });

  describe("already-published dedup", () => {
    it("skips videos that are already in the public videos table", async () => {
      await db.insert(videos).values({
        videoId: "published1",
        source: "round",
        title: "Published Title",
        publishedAt: "2024-09-01",
        publishedMs: Date.parse("2024-09-01"),
        channel: "ChannelAlpha",
        viewCount: 100,
        description: "Published description",
        style: 1,
        category: null,
        categoryKey: null,
        tournament: "TOC",
        roundLevel: "Finals",
        affTeam: "Team A",
        negTeam: "Team B",
        affWin: true,
        judgeDecision: null,
        isTopPick: false,
        speechDocsUrl: null,
        seasonYear: 2024,
        searchText: "published title channelalpha published description",
        updatedAt: new Date(),
      });

      vi.mocked(getVideosForChannel).mockResolvedValue([
        videoEntry("published1", ROUND_TITLE, "2024-09-01", "ChannelAlpha", 100, ROUND_DESC),
        videoEntry("new1", ROUND_TITLE, "2024-09-02", "ChannelAlpha", 200, ROUND_DESC),
      ]);

      const result = await resyncYouTubeRounds("admin@test.com");

      expect(result.success).toBe(true);
      expect(result.videosUpserted).toBe(1);

      const queued = await db.select().from(youtubeRoundVideos);
      expect(queued.map((row) => row.id)).toEqual(["new1"]);
    });
  });

  describe("channel scope and activity", () => {
    /** One old round on ChannelAlpha, so it has videos and counts as defunct. */
    async function makeAlphaDefunct() {
      await db.insert(youtubeRoundVideos).values({
        id: "old1",
        title: "Old round",
        publishedAt: "2020-01-01",
        channel: "ChannelAlpha",
        style: 1,
      });
    }

    const scannedNames = () => vi.mocked(getVideosForChannel).mock.calls.map((call) => call[1]);

    it("scans only active channels for the active scope, only defunct ones for the defunct scope", async () => {
      await makeAlphaDefunct();

      await resyncYouTubeRounds("cron", undefined, "active");
      expect(scannedNames()).toEqual(["ChannelBeta"]);

      vi.mocked(getVideosForChannel).mockClear();
      await resyncYouTubeRounds("admin@test.com", undefined, "defunct");
      expect(scannedNames()).toEqual(["ChannelAlpha"]);
    });

    it("scans channels with no stored videos first", async () => {
      await makeAlphaDefunct();
      await db.delete(youtubeChannels);
      await db.insert(youtubeChannels).values([
        { name: "ChannelAlpha", enabled: true, channelId: "UC_alpha" },
        { name: "ChannelBeta", enabled: true, channelId: "UC_beta" },
      ]);

      await resyncYouTubeRounds("admin@test.com");
      expect(scannedNames()).toEqual(["ChannelBeta", "ChannelAlpha"]);
    });

    it("scans just one channel by row id, paused or not", async () => {
      const [beta] = await db.select().from(youtubeChannels).where(eq(youtubeChannels.name, "ChannelBeta"));
      await db.update(youtubeChannels).set({ enabled: false }).where(eq(youtubeChannels.id, beta.id));

      const result = await resyncYouTubeRounds("admin@test.com", undefined, { channelId: beta.id });
      expect(scannedNames()).toEqual(["ChannelBeta"]);
      expect(result.channelsSynced).toBe(1);
    });

    it("records the newest upload, which moves a defunct channel back to active", async () => {
      await makeAlphaDefunct();
      vi.mocked(getVideosForChannel).mockImplementation(async (_id: string, name: string) =>
        name === "ChannelAlpha"
          ? [
              videoEntry("vlog1", "A vlog", new Date().toISOString().slice(0, 10), "ChannelAlpha", 1, ""),
              videoEntry("vlog0", "Older vlog", "2021-01-01", "ChannelAlpha", 1, ""),
            ]
          : [],
      );

      await resyncYouTubeRounds("admin@test.com", undefined, "defunct");

      const [alpha] = await db.select().from(youtubeChannels).where(eq(youtubeChannels.name, "ChannelAlpha"));
      expect(alpha.lastUploadAt).toBe(new Date().toISOString().slice(0, 10));
      expect(alpha.lastCheckedAt).toBeInstanceOf(Date);

      vi.mocked(getVideosForChannel).mockClear();
      await resyncYouTubeRounds("cron", undefined, "active");
      expect(scannedNames()).toContain("ChannelAlpha");
    });
  });

  describe("D1 write failures", () => {
    it("finishes the run when the channel bookkeeping write keeps failing", async () => {
      vi.mocked(getVideosForChannel).mockImplementation(async (_id: string, name: string) =>
        name === "ChannelAlpha" ? [videoEntry("vid-net")] : [],
      );
      const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
      const realBatch = db.batch.bind(db);
      // Every batch that touches youtube_channels fails like production did.
      const batchSpy = vi.spyOn(db, "batch").mockImplementation((async (statements: any[]) => {
        if (statements.some((statement) => /youtube_channels/.test(statement.toSQL().sql))) {
          throw new Error('Failed query: update "youtube_channels" set "last_checked_at" = ?', {
            cause: new Error("D1_ERROR: Network connection lost"),
          });
        }
        return realBatch(statements as any);
      }) as any);

      const result = await resyncYouTubeRounds("cron");

      expect(result.success).toBe(true);
      expect(result.videosUpserted).toBe(1);
      const stored = await db.select().from(youtubeRoundVideos).where(eq(youtubeRoundVideos.id, "vid-net"));
      expect(stored).toHaveLength(1);
      expect(errorLog).toHaveBeenCalledWith(
        "Failed to record YouTube channel check results:",
        expect.stringContaining("Network connection lost"),
      );
      batchSpy.mockRestore();
      errorLog.mockRestore();
    });

    it("records lastCheckedAt for every checked channel in one batch", async () => {
      const batchSpy = vi.spyOn(db, "batch");
      await resyncYouTubeRounds("cron");

      // Seeded Parli / Mock Trial channels resolve to no id under the mock, so
      // they are skipped before they are checked.
      const channels = (await db.select().from(youtubeChannels)).filter(
        (channel) => channel.addedBy !== "parli-seed" && channel.addedBy !== "mock-trial-seed",
      );
      expect(channels.every((channel) => channel.lastCheckedAt instanceof Date)).toBe(true);
      expect(batchSpy).toHaveBeenCalledTimes(1);
      batchSpy.mockRestore();
    });
  });

  describe("parliamentary channels", () => {
    it("subscribes every PARLI_CHANNELS channel once, across repeated scans", async () => {
      await resyncYouTubeRounds("cron");
      await resyncYouTubeRounds("cron");
      const names = (await db.select().from(youtubeChannels)).map((channel) => channel.name);
      for (const name of PARLI_CHANNELS) {
        expect(names.filter((n) => n === name)).toHaveLength(1);
      }
    });

    it("leaves a paused parli channel paused", async () => {
      await db.insert(youtubeChannels).values({ name: PARLI_CHANNELS[0], enabled: false });
      await resyncYouTubeRounds("cron");
      const rows = await db.select().from(youtubeChannels).where(eq(youtubeChannels.name, PARLI_CHANNELS[0]));
      expect(rows).toHaveLength(1);
      expect(rows[0].enabled).toBe(false);
    });
  });

  describe("Mock Trial channels and playlists", () => {
    it("subscribes every MOCK_TRIAL_CHANNELS channel once, across repeated scans", async () => {
      await resyncYouTubeRounds("cron");
      await resyncYouTubeRounds("cron");
      const names = (await db.select().from(youtubeChannels)).map((channel) => channel.name);
      for (const name of MOCK_TRIAL_CHANNELS) {
        expect(names.filter((n) => n === name)).toHaveLength(1);
      }
    });

    it("imports AMTA courtroom playlist videos as Mock Trial rounds", async () => {
      vi.mocked(getVideosForPlaylist).mockImplementation(async (playlistId: string) => {
        if (playlistId === MOCK_TRIAL_ROUND_PLAYLISTS[0]!.id) {
          return [
            videoEntry(
              "amta1",
              "OLT - R1 - Courtroom A",
              "2020-04-01",
              "American Mock Trial Association (AMTA)",
            ),
          ];
        }
        return [];
      });

      await resyncYouTubeRounds("cron");

      expect(getVideosForPlaylist).toHaveBeenCalledTimes(MOCK_TRIAL_PLAYLISTS.length);
      const rows = await db.select().from(youtubeRoundVideos).where(eq(youtubeRoundVideos.id, "amta1"));
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ style: 10, category: "Mock Trial" });
    });

    it("keeps coaching playlist videos as Mock Trial lectures", async () => {
      vi.mocked(getVideosForPlaylist).mockImplementation(async (playlistId: string) => {
        if (playlistId === MOCK_TRIAL_LECTURE_PLAYLISTS[0]!.id) {
          return [videoEntry("step1", "Mock Trial Step-by-Step: Opening Statements", "2022-01-01", "OJEN", 50, "coaching")];
        }
        return [];
      });

      await resyncYouTubeRounds("cron");

      const rows = await db.select().from(youtubeRoundVideos).where(eq(youtubeRoundVideos.id, "step1"));
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ style: null, category: "Mock Trial" });
    });

    it("keeps scanning when one playlist fails to retrieve", async () => {
      const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
      vi.mocked(getVideosForPlaylist).mockImplementation(async (playlistId: string) => {
        if (playlistId === MOCK_TRIAL_LECTURE_PLAYLISTS[1]!.id) {
          throw new Error("playlistNotFound");
        }
        if (playlistId === MOCK_TRIAL_LECTURE_PLAYLISTS[0]!.id) {
          return [videoEntry("step1", "Mock Trial Step-by-Step: Opening Statements", "2022-01-01", "OJEN", 50, "coaching")];
        }
        return [];
      });

      await resyncYouTubeRounds("cron");

      const rows = await db.select().from(youtubeRoundVideos).where(eq(youtubeRoundVideos.id, "step1"));
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ category: "Mock Trial" });
      expect(errorLog).toHaveBeenCalled();
      errorLog.mockRestore();
    });
  });
});
