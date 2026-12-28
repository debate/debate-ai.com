/**
 * @fileoverview Exercises the admin video-library read/write helpers against a
 * real in-memory SQLite database, the same approach
 * `seed-videos-to-db.test.ts` uses: the interesting behavior here is the
 * interaction between three tables (`videos`, `youtube_round_videos` and
 * `youtube_video_exclusions`), which a mocked drizzle handle cannot show.
 *
 * The regressions being pinned:
 * - editing a title has to rewrite `search_text`, or the public feed's search
 *   keeps matching the old title and misses the new one;
 * - editing a publish date has to rewrite `published_ms` and `season_year`,
 *   or the video sorts and season-filters by its old date;
 * - a one-field edit must not blank the rest of the row;
 * - removing a published video has to record an exclusion, or the next weekly
 *   YouTube resync re-ingests and re-publishes what an admin just removed.
 */
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vite-plus/test";
import * as schema from "../../database/schema";
import { applySchema } from "../../database/__tests__/schema-sql";
import {
  videoDocuments,
  videos,
  videoTranscripts,
  youtubeRoundVideos,
  youtubeVideoExclusions,
  type VideoTableInsert,
} from "../../database/schema";
import {
  buildLibraryUpdate,
  clearLibraryTotals,
  deleteLibraryVideo,
  listLibraryVideos,
  updateLibraryVideo,
  withLiveSearchText,
} from "../admin-library";

// Totals are cached per isolate; each test builds its own database.
beforeEach(() => clearLibraryTotals());

async function freshDb() {
  const client = createClient({ url: ":memory:" });
  await applySchema(client);
  return drizzle(client, { schema });
}

function videoRow(id: string, extra: Partial<VideoTableInsert> = {}): VideoTableInsert {
  return {
    videoId: id,
    source: "round",
    title: `Title ${id}`,
    publishedAt: "2024-09-01",
    publishedMs: Date.parse("2024-09-01"),
    channel: "Channel One",
    viewCount: 100,
    description: `Description ${id}`,
    style: 1,
    seasonYear: 2025,
    searchText: `title ${id} channel one description ${id}`,
    ...extra,
  };
}

describe("buildLibraryUpdate", () => {
  const current = {
    ...videoRow("abc"),
    updatedAt: new Date(0),
  } as any;

  it("writes only the fields the patch carries", () => {
    const update = buildLibraryUpdate(current, { title: "New title" }) as any;

    expect(update.title).toBe("New title");
    expect(update).not.toHaveProperty("channel");
    expect(update).not.toHaveProperty("tournament");
  });

  it("rebuilds search text from the merged row, not the patch alone", () => {
    const update = buildLibraryUpdate(current, { title: "New title" }) as any;

    expect(update.searchText).toBe("new title channel one description abc");
  });

  it("recomputes the sort and season columns when the publish date moves", () => {
    const update = buildLibraryUpdate(current, { publishedAt: "2019-03-04" }) as any;

    expect(update.publishedMs).toBe(Date.parse("2019-03-04"));
    expect(update.seasonYear).toBe(2019);
  });

  it("leaves the sort columns alone when the publish date is unchanged", () => {
    const update = buildLibraryUpdate(current, { publishedAt: "2024-09-01" }) as any;

    expect(update).not.toHaveProperty("publishedMs");
    expect(update).not.toHaveProperty("seasonYear");
  });

  it("keeps the stored publish date rather than accepting a blank one", () => {
    const update = buildLibraryUpdate(current, { publishedAt: "  " }) as any;

    expect(update).not.toHaveProperty("publishedAt");
    expect(update).not.toHaveProperty("publishedMs");
  });

  it("normalizes blank optional fields to null and keeps the tri-state winner", () => {
    const update = buildLibraryUpdate(current, {
      tournament: "   ",
      affWin: "",
      style: "3",
      isTopPick: "true",
    }) as any;

    expect(update.tournament).toBeNull();
    expect(update.affWin).toBeNull();
    expect(update.style).toBe(3);
    expect(update.isTopPick).toBe(true);
  });

  it("writes each side's arguments, trimmed, and blanks to null", () => {
    const update = buildLibraryUpdate(current, { arg1ac: "  Space plan ", arg2nr: "  " }) as any;

    expect(update.arg1ac).toBe("Space plan");
    expect(update.arg2nr).toBeNull();
  });

  it("clears the numeric style when a round is re-labelled a lecture", () => {
    const update = buildLibraryUpdate(current, { style: null }) as any;

    expect(update.style).toBeNull();
  });

  it("clears leftover lecture categories when promoting a video into Rounds", () => {
    const lecture = {
      ...current,
      style: null,
      category: "Novice & Introductory",
      categoryKey: "novice___introductory",
      source: "lecture",
    };
    const update = buildLibraryUpdate(lecture, { style: 4 }) as any;

    expect(update.style).toBe(4);
    expect(update.category).toBeNull();
    expect(update.categoryKey).toBeNull();
    expect(update.source).toBe("round");
  });

  it("keeps dual-shelf format categories when promoting into Rounds, while clearing split Parli", () => {
    const congress = {
      ...current,
      style: null,
      category: "Congress",
      categoryKey: "congress",
      source: "lecture",
    };
    const congressUpdate = buildLibraryUpdate(congress, { style: 9 }) as any;

    expect(congressUpdate.style).toBe(9);
    expect(congressUpdate).not.toHaveProperty("category");
    expect(congressUpdate).not.toHaveProperty("categoryKey");
    expect(congressUpdate.source).toBe("round");

    // Parli rounds and lectures are separate shelves, so promoting into style 8
    // drops the Parli lecture category.
    const parli = {
      ...current,
      style: null,
      category: "Parli",
      categoryKey: "parli",
      source: "lecture",
    };
    const parliUpdate = buildLibraryUpdate(parli, { style: 8 }) as any;

    expect(parliUpdate.style).toBe(8);
    expect(parliUpdate.category).toBeNull();
    expect(parliUpdate.categoryKey).toBeNull();
    expect(parliUpdate.source).toBe("round");
  });

  it("stores a demo debate's format, and clears it on a blank or unknown pick", () => {
    expect((buildLibraryUpdate(current, { demoStyle: "2" }) as any).demoStyle).toBe(2);
    expect((buildLibraryUpdate(current, { demoStyle: 3 }) as any).demoStyle).toBe(3);
    expect((buildLibraryUpdate(current, { demoStyle: null }) as any).demoStyle).toBeNull();
    expect((buildLibraryUpdate(current, { demoStyle: "" }) as any).demoStyle).toBeNull();
    expect((buildLibraryUpdate(current, { demoStyle: 99 }) as any).demoStyle).toBeNull();
    expect(buildLibraryUpdate(current, { title: "New title" })).not.toHaveProperty("demoStyle");
  });

  it("flags the row as admin-edited so a re-seed leaves it alone", () => {
    const update = buildLibraryUpdate(current, { title: "New title" }) as any;

    expect(update.adminEdited).toBe(true);
  });
});

describe("listLibraryVideos", () => {
  it("searches title, channel, tournament and video id", async () => {
    const db = await freshDb();
    await db.insert(videos).values([
      videoRow("a", { title: "Harvard octas" }),
      videoRow("b", { title: "Berkeley finals", tournament: "Berkeley" }),
      videoRow("c", { title: "Some lecture", channel: "Harvard Debate" }),
      videoRow("zqx9", { title: "Unrelated", channel: "Elsewhere" }),
    ]);

    const byTitle = await listLibraryVideos(db, { q: "Harvard" });
    expect(byTitle.videos.map((v: any) => v.videoId).sort()).toEqual(["a", "c"]);

    const byTournament = await listLibraryVideos(db, { q: "Berkeley" });
    expect(byTournament.videos.map((v: any) => v.videoId)).toEqual(["b"]);

    const byId = await listLibraryVideos(db, { q: "zqx9" });
    expect(byId.videos.map((v: any) => v.videoId)).toEqual(["zqx9"]);
  });

  it("treats a literal % or _ in the search text as itself, not a SQL wildcard", async () => {
    const db = await freshDb();
    await db.insert(videos).values([
      videoRow("a", { title: "Win 50% of the time" }),
      videoRow("b", { title: "Win 50 of the time" }),
      videoRow("c", { title: "Case_Neg debrief" }),
      videoRow("d", { title: "CaseXNeg debrief" }),
    ]);

    const byPercent = await listLibraryVideos(db, { q: "50%" });
    expect(byPercent.videos.map((v: any) => v.videoId)).toEqual(["a"]);

    const byUnderscore = await listLibraryVideos(db, { q: "Case_Neg" });
    expect(byUnderscore.videos.map((v: any) => v.videoId)).toEqual(["c"]);
  });

  it("filters lectures by their missing numeric style", async () => {
    const db = await freshDb();
    await db.insert(videos).values([
      videoRow("a", { style: 1 }),
      videoRow("b", { style: null, source: "lecture", category: "Demo Debates" }),
    ]);

    const lectures = await listLibraryVideos(db, { source: "lecture" });
    expect(lectures.videos.map((v: any) => v.videoId)).toEqual(["b"]);

    const policy = await listLibraryVideos(db, { style: 1 });
    expect(policy.videos.map((v: any) => v.videoId)).toEqual(["a"]);
  });

  it("says which videos have a transcript, and filters on it", async () => {
    const db = await freshDb();
    await db.insert(videos).values([videoRow("a"), videoRow("b"), videoRow("c")]);
    const now = new Date();
    await db.insert(videoDocuments).values([
      { videoId: "a", kind: "transcript", body: "## 1AC\n\nThe plan.", wordCount: 3, createdAt: now, updatedAt: now },
      // A saved-then-emptied transcript is not a transcript.
      { videoId: "b", kind: "transcript", body: "", wordCount: 0, createdAt: now, updatedAt: now },
      // Nor is a summary.
      { videoId: "c", kind: "summary", body: "Aff won.", wordCount: 2, createdAt: now, updatedAt: now },
    ]);
    await db.insert(videoTranscripts).values({ videoId: "c", lang: "en", snippets: "[]", fetchedAt: now });

    const all = await listLibraryVideos(db, {});
    const byId = Object.fromEntries(all.videos.map((v) => [v.videoId, v]));
    expect(byId.a.transcriptWords).toBe(3);
    expect(byId.b.transcriptWords).toBeNull();
    expect(byId.c.transcriptWords).toBeNull();
    expect(byId.a.hasCaptions).toBe(false);
    expect(byId.c.hasCaptions).toBe(true);

    const withTranscript = await listLibraryVideos(db, { transcript: "with" });
    expect(withTranscript.videos.map((v) => v.videoId)).toEqual(["a"]);
    expect(withTranscript.total).toBe(1);

    const without = await listLibraryVideos(db, { transcript: "without" });
    expect(without.videos.map((v) => v.videoId).sort()).toEqual(["b", "c"]);
  });

  it("pages with a total and clamps a page past the end", async () => {
    const db = await freshDb();
    await db.insert(videos).values(
      ["a", "b", "c", "d", "e"].map((id) => videoRow(id)),
    );

    const first = await listLibraryVideos(db, { limit: 2, page: 1 });
    expect(first.total).toBe(5);
    expect(first.pageCount).toBe(3);
    expect(first.videos).toHaveLength(2);

    const past = await listLibraryVideos(db, { limit: 2, page: 99 });
    expect(past.page).toBe(3);
    expect(past.videos).toHaveLength(1);
  });

  it("skips the full-table count on keyset pages and reuses a recent count", async () => {
    const db = await freshDb();
    await db.insert(videos).values([
      videoRow("a", { tournament: null }),
      videoRow("b", { tournament: null }),
      videoRow("c", { tournament: null }),
    ]);

    // The bulk auto-fill's keyset pages never show a total, so they must not
    // pay for the count that overloaded D1.
    const keyset = await listLibraryVideos(db, { incomplete: true, sort: "id", dir: "asc", afterId: "a" });
    expect(keyset.videos.map((v) => v.videoId)).toEqual(["b", "c"]);
    expect(keyset.total).toBeNull();

    const first = await listLibraryVideos(db, { incomplete: true });
    expect(first.total).toBe(3);

    // A row added behind this module's back is not counted until the cache
    // expires — the count is not rerun on every page.
    await db.insert(videos).values(videoRow("d", { tournament: null }));
    expect((await listLibraryVideos(db, { incomplete: true, page: 2 })).total).toBe(3);

    // Its own writes clear the cache, so the next page counts "d" too.
    await updateLibraryVideo(db, "a", { tournament: "TOC" });
    expect((await listLibraryVideos(db, { incomplete: true })).total).toBe(4);
  });

  it("sorts on the requested column and direction", async () => {
    const db = await freshDb();
    await db.insert(videos).values([
      videoRow("a", { viewCount: 10 }),
      videoRow("b", { viewCount: 300 }),
      videoRow("c", { viewCount: 50 }),
    ]);

    const mostViewed = await listLibraryVideos(db, { sort: "views", dir: "desc" });
    expect(mostViewed.videos.map((v: any) => v.videoId)).toEqual(["b", "c", "a"]);

    const leastViewed = await listLibraryVideos(db, { sort: "views", dir: "asc" });
    expect(leastViewed.videos.map((v: any) => v.videoId)).toEqual(["a", "c", "b"]);
  });
});

describe("updateLibraryVideo", () => {
  it("persists an edit without disturbing the untouched columns", async () => {
    const db = await freshDb();
    await db.insert(videos).values(videoRow("a", { tournament: "Glenbrooks" }));

    const updated = await updateLibraryVideo(db, "a", { title: "Corrected title" });

    expect(updated?.title).toBe("Corrected title");
    expect(updated?.tournament).toBe("Glenbrooks");
    expect(updated?.channel).toBe("Channel One");
    expect(updated?.searchText).toBe("corrected title channel one description a");
    expect(updated?.adminEdited).toBe(true);
  });

  it("returns null for a video that is not published", async () => {
    const db = await freshDb();

    expect(await updateLibraryVideo(db, "missing", { title: "x" })).toBeNull();
  });

  it("keeps search_text consistent when two admins edit different fields on the same video close together", async () => {
    // Reproduces the historical race: both admins read the row before
    // either writes, so each computes `search_text` from a snapshot of the
    // field they didn't touch — the second write must not let that stale
    // half win over the first admin's already-landed edit.
    const db = await freshDb();
    await db.insert(videos).values(videoRow("a"));
    const [current] = await db.select().from(videos).where(eq(videos.videoId, "a"));

    const titleEdit = withLiveSearchText(buildLibraryUpdate(current, { title: "New Title" }));
    const channelEdit = withLiveSearchText(buildLibraryUpdate(current, { channel: "New Channel" }));

    await db.update(videos).set(titleEdit).where(eq(videos.videoId, "a"));
    await db.update(videos).set(channelEdit).where(eq(videos.videoId, "a"));

    const [final] = await db.select().from(videos).where(eq(videos.videoId, "a"));
    expect(final?.title).toBe("New Title");
    expect(final?.channel).toBe("New Channel");
    expect(final?.searchText).toBe("new title new channel description a");
  });
});

describe("deleteLibraryVideo", () => {
  it("removes the video from both tables and records the exclusion", async () => {
    const db = await freshDb();
    await db.insert(videos).values(videoRow("a"));
    await db.insert(youtubeRoundVideos).values({
      id: "a",
      title: "Title a",
      publishedAt: "2024-09-01",
      channel: "Channel One",
      style: 1,
    });

    const removed = await deleteLibraryVideo(db, "a", "admin@example.com");

    expect(removed).toBe(true);
    expect(await db.select().from(videos).where(eq(videos.videoId, "a"))).toHaveLength(0);
    expect(
      await db.select().from(youtubeRoundVideos).where(eq(youtubeRoundVideos.id, "a")),
    ).toHaveLength(0);

    const [exclusion] = await db
      .select()
      .from(youtubeVideoExclusions)
      .where(eq(youtubeVideoExclusions.videoId, "a"));
    expect(exclusion?.deletedBy).toBe("admin@example.com");
  });

  it("reports a miss without writing an exclusion for a video it never had", async () => {
    const db = await freshDb();

    expect(await deleteLibraryVideo(db, "ghost", "admin@example.com")).toBe(false);
    expect(await db.select().from(youtubeVideoExclusions)).toHaveLength(0);
  });

  it("re-records the exclusion rather than failing on a second removal", async () => {
    const db = await freshDb();
    await db.insert(videos).values(videoRow("a"));

    expect(await deleteLibraryVideo(db, "a", "first@example.com")).toBe(true);
    // The row is gone, so a repeat is a no-op miss — and must not throw on
    // the exclusion primary key.
    expect(await deleteLibraryVideo(db, "a", "second@example.com")).toBe(false);

    const rows = await db.select().from(youtubeVideoExclusions);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.deletedBy).toBe("first@example.com");
  });
});
