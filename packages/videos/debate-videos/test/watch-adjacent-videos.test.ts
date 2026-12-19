/**
 * @fileoverview Next / previous targets for the watch playlist menu: stack
 * neighbors first, then the related feed.
 */

import { describe, expect, it } from "vite-plus/test";
import { watchAdjacentVideos } from "../src/lib/watch-adjacent-videos";
import type { VideoType } from "../src/types/videos";

function video(id: string): VideoType {
  return [id, `Title ${id}`, "2025-03-01", "Channel", 100, "", 4] as unknown as VideoType;
}

describe("watchAdjacentVideos", () => {
  it("uses stack neighbors when the current video sits in a multi-member stack", () => {
    const a = video("a");
    const b = video("b");
    const c = video("c");
    const related = [video("rel")];

    expect(watchAdjacentVideos("b", [a, b, c], related)).toEqual({
      previous: a,
      next: c,
    });
    expect(watchAdjacentVideos("a", [a, b, c], related)).toEqual({
      previous: null,
      next: b,
    });
  });

  it("falls through to the first related row after the last stack member", () => {
    const a = video("a");
    const b = video("b");
    const related = [video("rel1"), video("rel2")];

    expect(watchAdjacentVideos("b", [a, b], related)).toEqual({
      previous: a,
      next: related[0],
    });
  });

  it("uses the first related row as next when there is no multi-member stack", () => {
    const current = video("cur");
    const related = [video("rel1"), video("rel2")];

    expect(watchAdjacentVideos("cur", [current], related)).toEqual({
      previous: null,
      next: related[0],
    });
    expect(watchAdjacentVideos("cur", [], related)).toEqual({
      previous: null,
      next: related[0],
    });
  });

  it("disables both sides when there is no stack neighbor and no related row", () => {
    expect(watchAdjacentVideos("cur", [video("cur")], [])).toEqual({
      previous: null,
      next: null,
    });
  });
});
