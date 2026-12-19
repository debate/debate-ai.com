/**
 * @fileoverview The digest builder: which items count as new, how they are
 * ordered and capped per format, which sections drop out, and when nothing is
 * sent.
 */
import { describe, expect, it } from "vite-plus/test";
import { DAY_MS, buildDigest, digestPeriodLabel, digestSince } from "../../../src/lib/digest/build";
import type { DigestFileCandidate, DigestVideoCandidate } from "../../../src/lib/digest/types";

const NOW = Date.UTC(2026, 11, 1, 15);
const SINCE = NOW - 30 * DAY_MS;

const file = (id: number, daysAgo: number, extra: Partial<DigestFileCandidate> = {}): DigestFileCandidate => ({
  id,
  title: `File ${id}`,
  path: `/vcx27/file-${id}`,
  createdAtMs: NOW - daysAgo * DAY_MS,
  formatId: "policy",
  ...extra,
});
const round = (videoId: string, daysAgo: number, extra: Partial<DigestVideoCandidate> = {}): DigestVideoCandidate => ({
  videoId,
  title: `Round ${videoId}`,
  path: `/videos/${videoId}`,
  publishedMs: NOW - daysAgo * DAY_MS,
  isRound: true,
  formatId: "policy",
  viewCount: 100,
  isTopPick: false,
  ...extra,
});

describe("buildDigest", () => {
  it("returns null when nothing is new, so the send is skipped", () => {
    expect(buildDigest({ files: [], videos: [], lastSentAtMs: null, nowMs: NOW })).toBeNull();
    expect(
      buildDigest({ files: [file(1, 40)], videos: [round("old", 50)], lastSentAtMs: SINCE, nowMs: NOW }),
    ).toBeNull();
  });

  it("keeps only items created after the last send and up to now", () => {
    const digest = buildDigest({
      files: [file(1, 3), file(2, 30), file(3, 40), { ...file(4, 0), createdAtMs: NOW + 1 }],
      videos: [round("a", 1), round("b", 40)],
      lastSentAtMs: SINCE,
      nowMs: NOW,
    })!;
    expect(digest.formats).toHaveLength(1);
    expect(digest.formats[0].files.map((item) => item.title)).toEqual(["File 1"]);
    expect(digest.formats[0].rounds.map((item) => item.title)).toEqual(["Round a"]);
  });

  it("covers the last 30 days before the first send", () => {
    expect(digestSince(null, NOW)).toBe(SINCE);
    expect(digestSince(NOW - DAY_MS, NOW)).toBe(NOW - DAY_MS);
    expect(digestPeriodLabel(SINCE, NOW)).toBe("Nov 1 – Dec 1");
  });

  it("orders tip rounds by top-pick then views, and caps each format", () => {
    const videos = [
      round("low", 1, { viewCount: 10, isTopPick: false }),
      round("goat", 5, { viewCount: 5, isTopPick: true }),
      round("hot", 2, { viewCount: 900, isTopPick: false }),
      round("mid", 3, { viewCount: 50, isTopPick: false }),
    ];
    const digest = buildDigest({
      files: [],
      videos,
      lastSentAtMs: SINCE,
      nowMs: NOW,
      caps: { roundsPerFormat: 3 },
    })!;
    expect(digest.formats[0].rounds.map((item) => item.title)).toEqual(["Round goat", "Round hot", "Round mid"]);
    expect(digest.totals.rounds).toBe(4);
  });

  it("takes the two newest files per format", () => {
    const files = [file(1, 1), file(2, 2), file(3, 3), file(4, 4, { formatId: "ld", path: "/lda27/f-4" })];
    const digest = buildDigest({
      files,
      videos: [],
      lastSentAtMs: SINCE,
      nowMs: NOW,
      caps: { filesPerFormat: 2 },
    })!;
    const byId = Object.fromEntries(digest.formats.map((format) => [format.id, format]));
    expect(byId.policy.files.map((item) => item.title)).toEqual(["File 1", "File 2"]);
    expect(byId.ld.files.map((item) => item.title)).toEqual(["File 4"]);
    expect(digest.totals.files).toBe(4);
  });

  it("counts a duplicated item once", () => {
    const digest = buildDigest({
      files: [file(1, 2), file(1, 2)],
      videos: [round("a", 1), round("a", 1)],
      lastSentAtMs: SINCE,
      nowMs: NOW,
    })!;
    expect(digest.totals).toEqual({ files: 1, rounds: 1 });
  });

  it("omits a format with nothing new instead of failing", () => {
    const digest = buildDigest({
      files: [],
      videos: [round("a", 1, { formatId: "pf" })],
      lastSentAtMs: SINCE,
      nowMs: NOW,
    })!;
    expect(digest.formats.map((format) => format.id)).toEqual(["pf"]);
    expect(digest.formats[0].files).toEqual([]);
    expect(digest.formats[0].rounds).toEqual([{ title: "Round a", href: "/videos/a" }]);
  });

  it("ignores lectures and rounds outside the four formats", () => {
    const digest = buildDigest({
      files: [file(1, 1, { formatId: null })],
      videos: [
        round("lecture", 1, { isRound: false, formatId: null }),
        round("congress", 1, { formatId: null, style: 9 }),
        round("policy", 1, { formatId: "policy" }),
      ],
      lastSentAtMs: SINCE,
      nowMs: NOW,
    })!;
    expect(digest.formats).toHaveLength(1);
    expect(digest.formats[0].rounds.map((item) => item.title)).toEqual(["Round policy"]);
    expect(digest.totals.files).toBe(0);
  });

  it("carries each item's page and detail line", () => {
    const digest = buildDigest({
      files: [file(7, 1, { detail: "Policy · 42 cards" })],
      videos: [],
      lastSentAtMs: SINCE,
      nowMs: NOW,
    })!;
    expect(digest.formats[0].files).toEqual([{ title: "File 7", href: "/vcx27/file-7", detail: "Policy · 42 cards" }]);
  });

  it("emits formats in Policy → College → LD → PF order", () => {
    const digest = buildDigest({
      files: [
        file(1, 1, { formatId: "pf" }),
        file(2, 1, { formatId: "college" }),
        file(3, 1, { formatId: "ld" }),
        file(4, 1, { formatId: "policy" }),
      ],
      videos: [],
      lastSentAtMs: SINCE,
      nowMs: NOW,
    })!;
    expect(digest.formats.map((format) => format.id)).toEqual(["policy", "college", "ld", "pf"]);
  });
});
