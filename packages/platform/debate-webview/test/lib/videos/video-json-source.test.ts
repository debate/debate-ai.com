/**
 * @fileoverview JSON `/api/videos` fallback: the compact fixture set the
 * deploy smoke gate relies on when local wrangler has no seeded D1.
 */
import { describe, expect, it } from "vite-plus/test";

import {
  getVideoRowsFromJson,
  isVideoJsonFixtureFallback,
  VIDEO_JSON_IS_FIXTURE_FALLBACK,
} from "../../../src/lib/videos/video-json-source";

describe("getVideoRowsFromJson", () => {
  it("marks the source as the smoke/dev fixture fallback", () => {
    expect(VIDEO_JSON_IS_FIXTURE_FALLBACK).toBe(true);
    expect(isVideoJsonFixtureFallback()).toBe(true);
  });

  it("returns enough rounds and lectures for the deploy smoke data-path check", async () => {
    const rows = await getVideoRowsFromJson();
    expect(rows.length).toBeGreaterThanOrEqual(5);
    expect(rows.some((row) => row.source === "round")).toBe(true);
    expect(rows.some((row) => row.source === "lecture")).toBe(true);
    expect(new Set(rows.map((row) => row.videoId)).size).toBe(rows.length);
  });

  it("includes a known college finals id the route-lookup suite also uses", async () => {
    const rows = await getVideoRowsFromJson();
    expect(rows.map((row) => row.videoId)).toContain("qx7Xx_6exzk");
  });

  it("includes a redo video so the local watch page can show the judging vote", async () => {
    const rows = await getVideoRowsFromJson();
    expect(rows.map((row) => row.videoId)).toContain("B0xEo-aIFHg");
  });
});
