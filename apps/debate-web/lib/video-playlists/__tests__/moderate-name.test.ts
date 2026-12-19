/**
 * @fileoverview Playlist-name LLM moderation: parse rules and fail-closed path.
 */

import { describe, expect, it, vi } from "vite-plus/test";
import {
  moderatePlaylistName,
  parsePlaylistNameModeration,
  playlistNameModerationPrompt,
} from "../moderate-name";

describe("parsePlaylistNameModeration", () => {
  it("accepts PASS", () => {
    expect(parsePlaylistNameModeration("PASS")).toEqual({ ok: true });
    expect(parsePlaylistNameModeration("pass\nextra")).toEqual({ ok: true });
  });

  it("rejects FAIL with the model's reason", () => {
    expect(parsePlaylistNameModeration("FAIL: Too explicit.")).toEqual({
      ok: false,
      reason: "Too explicit.",
    });
  });

  it("fails closed on ambiguous replies", () => {
    expect(parsePlaylistNameModeration("maybe")).toMatchObject({ ok: false });
  });
});

describe("moderatePlaylistName", () => {
  it("builds a prompt that includes the name", () => {
    expect(playlistNameModerationPrompt("Finals PF")).toContain("Finals PF");
  });

  it("passes when the model says PASS", async () => {
    const result = await moderatePlaylistName("Finals PF", async () => "PASS");
    expect(result).toEqual({ ok: true });
  });

  it("rejects when the model says FAIL", async () => {
    const result = await moderatePlaylistName("bad", async () => "FAIL: Not school-appropriate.");
    expect(result).toEqual({ ok: false, reason: "Not school-appropriate." });
  });

  it("fails closed when no model answers", async () => {
    const result = await moderatePlaylistName("Finals PF", async () => null);
    expect(result).toMatchObject({ ok: false, unavailable: true });
  });

  it("refuses an empty name without calling the model", async () => {
    const moderate = vi.fn(async () => "PASS");
    const result = await moderatePlaylistName("  ", moderate);
    expect(result).toMatchObject({ ok: false });
    expect(moderate).not.toHaveBeenCalled();
  });
});
