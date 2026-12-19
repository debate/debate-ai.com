/**
 * @fileoverview Resolving a video from the addresses people actually share.
 *
 * Runs against the JSON fallback (no database is reachable here), fed a few
 * real videos copied from the library's former `data/videos` assets: an old
 * `/videos/watch/<title>-<id>` link, and a round's current and older paths
 * under `/videos`.
 */

import { describe, expect, it, vi } from "vite-plus/test";
import { buildVideoRows, type VideoTuple } from "@debate-ai/videos/src/data/video-rows";
import { legacyVideoRouteHref, videoLibraryRouteHref, videoRouteHref, type VideoType } from "@debate-ai/videos";

vi.mock("@/lib/database/context", () => ({
  getDBFromContext: () => {
    throw new Error("no database in tests");
  },
  getCorpusDBFromContext: () => {
    throw new Error("no database in tests");
  },
}));

/** Copied from `rounds-college.json` (descriptions shortened). */
const COLLEGE_ROUNDS = [
  ["uQ1-3BOv_6E", "NDT 2026 - Octas - AFF Kansas LS v NEG Michigan SS", "2026-04-02", "Kansas Debate", 1840, "", 4, "NDT", "Octas", "Kansas LS", "Michigan SS", null, null, null, null, false, null],
  ["pQ2p9xUntag", "Kentucky Round Robin - Greenhill vs Westminster", "2027-01-20", "Kentucky Debate", 210, "", 1, null, "Finals", null, null, null, null, null, null, false, null, 2027],
  ["kyR3michDtm", "Kentucky 2026 - Round 3 - Michigan GV vs Dartmouth CG", "2026-10-10", "Kentucky Debate", 120, "", 4, "Kentucky", "Round 3", "Michigan GV", "Dartmouth CG", null, null, null, null, false, null, 2027],
  ["qx7Xx_6exzk", "NDT 2022 - Finals - Dartmouth SV (Aff) vs Michigan PR (Neg)", "2022-04-05", "Jacob Wilkus", 23533, "NDT 2022 - Finals", 4, "NDT 2022", "Finals", "Dartmouth SV", "Michigan PR", null, null, null, null, true],
] as unknown as VideoTuple[];

/** Copied from `debate-lectures.json` (description shortened). */
const LECTURES = [
  ["Afl7_hl-H0c", "2022 NDT Finals - Dartmouth SV vs Michigan PR  - Round Analysis Infographic for Classrooms", "2026-08-03", "d3v", 1, "Full Round: https://www.youtube.com/watch?v=qx7Xx_6exzk", "Round Analysis"],
] as unknown as VideoTuple[];

vi.mock("@debate-ai/webview/lib/videos/video-json-source", () => ({
  getVideoRowsFromJson: async () =>
    buildVideoRows({
      rounds: [{ data: COLLEGE_ROUNDS }],
      lectures: { data: LECTURES },
      topPicks: { data: [] },
    }),
}));

const { getVideoBySlug, getVideoByRouteSegments, getVideoPage, resolveVideoRoute } = await import(
  "../video-repository"
);

/** Splits a `/videos/...` path into its segments. */
const segmentsOf = (href: string) => href.replace(/^\/videos\//, "").split("/");

describe("getVideoBySlug", () => {
  it("resolves an old watch slug by the video id appended to it", async () => {
    const video = await getVideoBySlug(
      "2022-ndt-finals-dartmouth-sv-vs-michigan-pr-round-analysis-infographic-for-Afl7_hl-H0c",
    );
    expect(video?.[0]).toBe("Afl7_hl-H0c");
  });

  it("resolves a bare title slug", async () => {
    const page = await getVideoPage({ source: "all", limit: 1, offset: 0 });
    const [first] = page.videos;
    const { slugifyVideoTitle } = await import("@debate-ai/videos");
    const video = await getVideoBySlug(slugifyVideoTitle(first[1] as string));
    expect(video && slugifyVideoTitle(video[1] as string)).toBe(
      slugifyVideoTitle(first[1] as string),
    );
  });

  it("returns null for a slug naming nothing", async () => {
    expect(await getVideoBySlug("no-such-video-anywhere-zzzz")).toBeNull();
  });
});

describe("getVideoByRouteSegments", () => {
  it("resolves a tagged round at its four-segment and older three-segment paths", async () => {
    const page = await getVideoPage({ source: "all", limit: 200, offset: 0 });
    const round = page.videos.find((v) => {
      const href = videoLibraryRouteHref(v as unknown as VideoType);
      return href.split("/").length === 7;
    }) as unknown as VideoType | undefined;
    expect(round).toBeDefined();

    const current = await getVideoByRouteSegments(segmentsOf(videoLibraryRouteHref(round!)));
    expect(current?.[0]).toBe(round![0]);

    const legacy = await getVideoByRouteSegments(segmentsOf(legacyVideoRouteHref(round!)));
    expect(legacy && videoRouteHref(legacy as unknown as VideoType)).toBe(
      videoRouteHref(round!),
    );
  });

  it("resolves a round's path with the bare-year season links used before", async () => {
    const video = await getVideoByRouteSegments(["2022", "ndt", "finals", "dartmouth-sv-michigan-pr"]);
    expect(video).not.toBeNull();
    expect(videoLibraryRouteHref(video as unknown as VideoType)).toBe(
      "/videos/21-22/cpd/ndt/finals/dartmouth-sv-michigan-pr",
    );
    expect(videoRouteHref(video as unknown as VideoType)).toBe("/cpd22/ndt/finals/dartmouth-sv-michigan-pr");
    expect(
      (await getVideoByRouteSegments(["21-22", "ndt", "finals", "dartmouth-sv-michigan-pr"]))?.[0],
    ).toBe(video?.[0]);
  });

  it("resolves a round read from a lecture's title, stored under another season", async () => {
    const video = await getVideoByRouteSegments([
      "2022",
      "ndt",
      "finals",
      "dartmouth-sv-michigan-pr",
      "analysis",
    ]);
    expect(video?.[0]).toBe("Afl7_hl-H0c");
  });

  it("resolves the analysis at the four-segment path it had before", async () => {
    const video = await getVideoByRouteSegments([
      "2022",
      "ndt",
      "finals",
      "dartmouth-sv-vs-michigan-pr-round-analysis",
    ]);
    expect(video?.[0]).toBe("Afl7_hl-H0c");
  });

  it("gives an untagged final a titled address and resolves its old partial one", async () => {
    const current = await getVideoByRouteSegments([
      "2027",
      "policy",
      "finals-kentucky-round-robin-greenhill-vs-westminster",
    ]);
    expect(current?.[0]).toBe("pQ2p9xUntag");
    expect(videoRouteHref(current as unknown as VideoType)).toBe(
      "/videos/26-27/vcx/finals-kentucky-round-robin-greenhill-vs-westminster",
    );

    const partial = await getVideoByRouteSegments(["2027", "policy", "finals"]);
    expect(partial?.[0]).toBe("pQ2p9xUntag");
    expect((await getVideoByRouteSegments(["26-27", "policy", "finals"]))?.[0]).toBe("pQ2p9xUntag");
  });

  it("resolves a round at its address with the format segment", async () => {
    expect(
      (await getVideoByRouteSegments(["21-22", "cpd", "ndt", "finals", "dartmouth-sv-michigan-pr"]))?.[0],
    ).toBe("qx7Xx_6exzk");
  });

  it("reads a speech and view after the address", async () => {
    const base = ["21-22", "cpd", "ndt", "finals", "dartmouth-sv-michigan-pr"];
    const both = await resolveVideoRoute([...base, "2ar", "outcomes"]);
    expect(both?.video[0]).toBe("qx7Xx_6exzk");
    expect(both?.suffix).toEqual(["2ar", "outcomes"]);
    const viewOnly = await resolveVideoRoute([...base, "transcript"]);
    expect(viewOnly?.video[0]).toBe("qx7Xx_6exzk");
    expect(viewOnly?.suffix).toEqual(["transcript"]);
    expect((await resolveVideoRoute(base))?.suffix).toEqual([]);
  });

  it("keeps an address that is some video's own over a speech reading of it", async () => {
    // The analysis lecture's address is the old round path plus `/analysis`,
    // which is also a view word.
    const match = await resolveVideoRoute(["2022", "ndt", "finals", "dartmouth-sv-michigan-pr", "analysis"]);
    expect(match?.video[0]).toBe("Afl7_hl-H0c");
    expect(match?.suffix).toEqual([]);
  });

  it("files a prelim under r3 and still resolves its old round-3 path", async () => {
    const current = await resolveVideoRoute(["26-27", "cpd", "kentucky", "r3", "michigan-gv-dartmouth-cg"]);
    expect(current?.video[0]).toBe("kyR3michDtm");
    expect(videoLibraryRouteHref(current!.video as unknown as VideoType)).toBe(
      "/videos/26-27/cpd/kentucky/r3/michigan-gv-dartmouth-cg",
    );
    expect(videoRouteHref(current!.video as unknown as VideoType)).toBe("/cpd27/kentucky/r3/michigan-gv-dartmouth-cg");
    const old = await resolveVideoRoute(["26-27", "cpd", "kentucky", "round-3", "michigan-gv-dartmouth-cg", "2ac"]);
    expect(old?.video[0]).toBe("kyR3michDtm");
    expect(old?.suffix).toEqual(["2ac"]);
  });

  it("resolves the /videos segments a short /<topic code> address stands for", async () => {
    // `app/videos/code` turns `/cpd22/ndt/finals/<teams>` into these.
    const match = await resolveVideoRoute(["21-22", "cpd", "ndt", "finals", "dartmouth-sv-michigan-pr", "2nr", "outcomes"]);
    expect(match?.video[0]).toBe("qx7Xx_6exzk");
    expect(match?.suffix).toEqual(["2nr", "outcomes"]);
    expect(videoRouteHref(match!.video as unknown as VideoType)).toBe("/cpd22/ndt/finals/dartmouth-sv-michigan-pr");
  });

  it("returns null for a path naming nothing", async () => {
    expect(await getVideoByRouteSegments(["2022", "ndt", "finals", "nobody-vs-noone"])).toBeNull();
    expect(await getVideoByRouteSegments(["2022"])).toBeNull();
  });
});
