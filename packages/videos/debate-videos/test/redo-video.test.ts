/**
 * @fileoverview Redo videos are Practice Speech uploads that name a tournament
 * round. Skill drills that only share the "Practice Speech" prefix stay lectures.
 */
import { describe, expect, it } from "vite-plus/test";
import { isRedoVideo } from "../src/lib/redo-video";
import { canVoteOnVideo, parseRoundVoteBody } from "../src/lib/round-video-vote";

describe("isRedoVideo", () => {
  it("recognises Practice Speech redos of named rounds", () => {
    expect(isRedoVideo("Practice Speech 2AR | 2016 Tournament of Champions LD Round 4")).toBe(true);
    expect(isRedoVideo("Practice Speech 2NR | 2015 Tournament of Champions LD Finals")).toBe(true);
    expect(isRedoVideo("Practice Speech 2NR | 2012 Victory Briefs Tournament LD Octofinals")).toBe(true);
  });

  it("leaves ordinary lectures and skill drills as lectures", () => {
    expect(isRedoVideo("Practice Speech 2NR | Answering Frivolous 1AR Theory")).toBe(false);
    expect(isRedoVideo("Giving a Good 2AR")).toBe(false);
    expect(isRedoVideo("2016 Tournament of Champions LD Round 4")).toBe(false);
    expect(isRedoVideo("")).toBe(false);
  });
});

describe("canVoteOnVideo", () => {
  it("allows rounds, demo debates and redo videos, not lectures", () => {
    expect(canVoteOnVideo({ title: "NDT Finals", style: 4 })).toBe(true);
    expect(
      canVoteOnVideo({ title: "Debate Drills Demo Debate | Septober 2025", category: "Demo Debates", demoStyle: 2 }),
    ).toBe(true);
    expect(canVoteOnVideo({ title: "Practice Speech 1AR | 2015 Tournament of Champions LD Finals" })).toBe(true);
    expect(canVoteOnVideo({ title: "Giving a Good 2AR", category: "Affirmative Strategy" })).toBe(false);
  });
});

describe("parseRoundVoteBody", () => {
  it("accepts Aff or Neg with a written reason", () => {
    expect(parseRoundVoteBody({ id: "abc", side: "aff", reason: "  The 2AR weighed better.  " })).toEqual({
      ok: true,
      videoId: "abc",
      side: "aff",
      reason: "The 2AR weighed better.",
    });
  });

  it("rejects a missing side or reason", () => {
    expect(parseRoundVoteBody({ id: "abc", side: "aff", reason: "   " }).ok).toBe(false);
    expect(parseRoundVoteBody({ id: "abc", side: "draw", reason: "Close." }).ok).toBe(false);
    expect(parseRoundVoteBody(null).ok).toBe(false);
  });
});
