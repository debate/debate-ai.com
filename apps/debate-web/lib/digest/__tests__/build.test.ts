/**
 * @fileoverview The digest builder: which items count as new, how they are
 * ordered and capped, which sections drop out, and when nothing is sent.
 */
import { describe, expect, it } from "vitest";
import { REBUTTAL_PLAYLISTS } from "@debate-ai/practice-rounds/src/rebuttal-playlists/playlists";
import { DAY_MS, buildDigest, digestPeriodLabel, digestSince } from "../build";
import { DRILLS_PATH, drillsForVideos } from "../drills";
import type { DigestFileCandidate, DigestVideoCandidate } from "../types";

const NOW = Date.UTC(2026, 11, 1, 15);
const SINCE = NOW - 7 * DAY_MS;

const file = (id: number, daysAgo: number, extra: Partial<DigestFileCandidate> = {}): DigestFileCandidate => ({
  id,
  title: `File ${id}`,
  path: `/vcx27/file-${id}`,
  createdAtMs: NOW - daysAgo * DAY_MS,
  ...extra,
});
const video = (videoId: string, daysAgo: number, extra: Partial<DigestVideoCandidate> = {}): DigestVideoCandidate => ({
  videoId,
  title: `Video ${videoId}`,
  path: `/videos/${videoId}`,
  publishedMs: NOW - daysAgo * DAY_MS,
  isRound: false,
  ...extra,
});

describe("buildDigest", () => {
  it("returns null when nothing is new, so the send is skipped", () => {
    expect(buildDigest({ files: [], videos: [], drills: [], lastSentAtMs: null, nowMs: NOW })).toBeNull();
    expect(
      buildDigest({ files: [file(1, 20)], videos: [video("old", 30)], drills: [], lastSentAtMs: SINCE, nowMs: NOW }),
    ).toBeNull();
  });

  it("keeps only items created after the last send and up to now", () => {
    const digest = buildDigest({
      files: [file(1, 3), file(2, 7), file(3, 10), { ...file(4, 0), createdAtMs: NOW + 1 }],
      videos: [video("a", 1), video("b", 10)],
      drills: [],
      lastSentAtMs: SINCE,
      nowMs: NOW,
    })!;
    expect(digest.files.map((item) => item.title)).toEqual(["File 1"]);
    expect(digest.videos.map((item) => item.title)).toEqual(["Video a"]);
  });

  it("covers the last 7 days before the first send", () => {
    expect(digestSince(null, NOW)).toBe(SINCE);
    expect(digestSince(NOW - DAY_MS, NOW)).toBe(NOW - DAY_MS);
    expect(digestPeriodLabel(SINCE, NOW)).toBe("Nov 24 – Dec 1");
  });

  it("orders newest first and caps each section, reporting the uncapped totals", () => {
    // Twelve items inside the week window, spaced a minute apart so order is stable.
    const files = Array.from({ length: 12 }, (_, i) => ({
      ...file(i + 1, 1),
      createdAtMs: NOW - (i + 1) * 60_000,
    }));
    const digest = buildDigest({ files, videos: [], drills: [], lastSentAtMs: SINCE, nowMs: NOW, caps: { files: 3 } })!;
    expect(digest.files.map((item) => item.title)).toEqual(["File 1", "File 2", "File 3"]);
    expect(digest.totals.files).toBe(12);
  });

  it("counts a duplicated item once", () => {
    const digest = buildDigest({
      files: [file(1, 2), file(1, 2)],
      videos: [video("a", 1), video("a", 1)],
      drills: [],
      lastSentAtMs: SINCE,
      nowMs: NOW,
    })!;
    expect(digest.totals).toEqual({ files: 1, videos: 1, rounds: 0, drills: 0 });
  });

  it("leaves a section with nothing new empty instead of failing", () => {
    const digest = buildDigest({ files: [], videos: [video("a", 1)], drills: [], lastSentAtMs: SINCE, nowMs: NOW })!;
    expect(digest.files).toEqual([]);
    expect(digest.drills).toEqual([]);
    expect(digest.rounds).toEqual([]);
    expect(digest.videos).toEqual([{ title: "Video a", href: "/videos/a" }]);
  });

  it("splits lecture videos and round videos into separate sections", () => {
    const digest = buildDigest({
      files: [],
      videos: [video("lecture", 1), video("round", 2, { isRound: true, title: "TOC Finals" })],
      drills: [],
      lastSentAtMs: SINCE,
      nowMs: NOW,
    })!;
    expect(digest.videos).toEqual([{ title: "Video lecture", href: "/videos/lecture" }]);
    expect(digest.rounds).toEqual([{ title: "TOC Finals", href: "/videos/round" }]);
    expect(digest.totals).toEqual({ files: 0, videos: 1, rounds: 1, drills: 0 });
  });

  it("carries each item's page and detail line", () => {
    const digest = buildDigest({
      files: [file(7, 1, { detail: "Policy · 42 cards" })],
      videos: [],
      drills: [],
      lastSentAtMs: SINCE,
      nowMs: NOW,
    })!;
    expect(digest.files).toEqual([{ title: "File 7", href: "/vcx27/file-7", detail: "Policy · 42 cards" }]);
  });
});

describe("drillsForVideos", () => {
  const inPlaylist = REBUTTAL_PLAYLISTS[0].videos[0];

  it("gives a drill for a new video that is in a Rebuttal Playlist, and none for one that is not", () => {
    const drills = drillsForVideos(
      [video(inPlaylist.videoId, 2), video("not-in-any-playlist", 1)],
      REBUTTAL_PLAYLISTS,
    );
    expect(drills.length).toBeGreaterThanOrEqual(1);
    expect(drills.every((drill) => drill.key.endsWith(`:${inPlaylist.videoId}`))).toBe(true);
    expect(drills[0].path).toBe(DRILLS_PATH);
    expect(drills[0].title).toContain(`Video ${inPlaylist.videoId}`);
    expect(drills[0].detail).toContain(REBUTTAL_PLAYLISTS[0].title);
  });

  it("feeds the builder, ordered like its video", () => {
    const [a, b] = REBUTTAL_PLAYLISTS[1].videos;
    const drills = drillsForVideos([video(a.videoId, 5), video(b.videoId, 1)], REBUTTAL_PLAYLISTS);
    const digest = buildDigest({ files: [], videos: [], drills, lastSentAtMs: SINCE, nowMs: NOW })!;
    expect(digest.drills.map((item) => item.title)).toEqual([
      `Redo the last rebuttal: Video ${b.videoId}`,
      `Redo the last rebuttal: Video ${a.videoId}`,
    ]);
  });
});
