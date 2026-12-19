import { describe, expect, it } from "vite-plus/test";

import {
  PLAYLIST_LEVEL_LABELS,
  REBUTTAL_PLAYLISTS,
  findPlaylist,
  findPlaylistVideo,
} from "../../src/rebuttal-playlists/playlists";
import { doneVideos, playlistProgress, rebuttalRank, REBUTTAL_RANKS, totalRebuttals } from "../../src/rebuttal-playlists/progress";
import { aiRebuttalPrompt, coachPrompt, drillJudgePrompt, lastRebuttalName } from "../../src/rebuttal-playlists/prompts";
import {
  DRILL_ACTIONS,
  aiOwesRebuttal,
  applyAiRebuttal,
  applyDrillDecision,
  applyDrillMove,
  availableDrillMoves,
  canJoinDrill,
  createDrill,
  drillSideOf,
  isVsAi,
  joinDrill,
  pickPartnerDrill,
  rebuttalError,
  seatCoachUses,
  seatHolder,
  seatText,
  type DrillState,
} from "../../src/rebuttal-playlists/rules";
import {
  AI_PARTNER_ID,
  MAX_COACH_USES,
  MAX_REBUTTAL_LENGTH,
  MIN_REBUTTAL_LENGTH,
  type RebuttalDrill,
  type RebuttalPlaylist,
} from "../../src/rebuttal-playlists/types";
import { isDrillSide, isDrillStatus, parseNewRebuttalDrill, parseRebuttalDrillUpdate } from "../../src/rebuttal-playlists/validation";

const NOW = 1_800_000_000;
const TEXT = "x".repeat(MIN_REBUTTAL_LENGTH);

const waiting = (side: "aff" | "neg" = "aff") => createDrill({ creatorId: "alice", side, vsAi: false }, NOW);
const vsAi = (side: "aff" | "neg" = "aff") => createDrill({ creatorId: "alice", side, vsAi: true }, NOW);
const paired = (side: "aff" | "neg" = "aff") => joinDrill(waiting(side), "bob");

describe("seat helpers", () => {
  it("answers who sits where, whichever side the starter took", () => {
    const aff = paired("aff");
    expect(isVsAi(aff)).toBe(false);
    expect(isVsAi(vsAi())).toBe(true);
    expect(drillSideOf(aff, "alice")).toBe("aff");
    expect(drillSideOf(aff, "bob")).toBe("neg");
    expect(drillSideOf(aff, "mallory")).toBeNull();
    expect(drillSideOf(waiting(), "bob")).toBeNull();
    const neg = paired("neg");
    expect(drillSideOf(neg, "alice")).toBe("neg");
    expect(drillSideOf(neg, "bob")).toBe("aff");
    expect(seatHolder(aff, "aff")).toBe("alice");
    expect(seatHolder(aff, "neg")).toBe("bob");
    expect(seatHolder(waiting(), "neg")).toBeNull();
  });

  it("reads each side's text and coach uses", () => {
    const state: DrillState = { ...paired("aff"), creatorText: "mine", partnerText: "theirs", creatorCoachUses: 1, partnerCoachUses: 2 };
    expect(seatText(state, "aff")).toBe("mine");
    expect(seatText(state, "neg")).toBe("theirs");
    expect(seatCoachUses(state, "aff")).toBe(1);
    expect(seatCoachUses(state, "neg")).toBe(2);
  });
});

describe("rebuttalError", () => {
  it("refuses non-text, short and over-long rebuttals, counting trimmed characters", () => {
    expect(rebuttalError(undefined)).toBe("Write your rebuttal first.");
    expect(rebuttalError(12)).toBe("Write your rebuttal first.");
    expect(rebuttalError(`  ${"x".repeat(MIN_REBUTTAL_LENGTH - 1)}  `)).toBe(`A rebuttal needs at least ${MIN_REBUTTAL_LENGTH} characters.`);
    expect(rebuttalError("x".repeat(MAX_REBUTTAL_LENGTH + 1))).toBe("A rebuttal can be at most 7,000 characters.");
    expect(rebuttalError(TEXT)).toBeNull();
    expect(rebuttalError("x".repeat(MAX_REBUTTAL_LENGTH))).toBeNull();
  });
});

describe("joining and picking partners", () => {
  it("won't let anyone join a drill that already has a partner, isn't waiting, or has expired", () => {
    expect(canJoinDrill(paired(), "carol", "neg", NOW)).toBe(false);
    expect(canJoinDrill(vsAi(), "carol", "neg", NOW)).toBe(false);
    expect(canJoinDrill({ ...waiting(), status: "cancelled" }, "carol", "neg", NOW)).toBe(false);
    expect(canJoinDrill(waiting("neg"), "carol", "aff", NOW)).toBe(true);
    expect(canJoinDrill(waiting("neg"), "carol", "neg", NOW)).toBe(false);
  });

  it("keeps a starter's rebuttal when a partner joins", () => {
    const joined = joinDrill({ ...waiting(), creatorText: "already in" }, "bob");
    expect(joined).toMatchObject({ creatorText: "already in", partnerId: "bob", status: "writing" });
  });

  it("picks nothing from an empty list, and ties go to the first of the oldest", () => {
    expect(pickPartnerDrill([], "bob", "neg", NOW)).toBeNull();
    const a = { id: "a", state: createDrill({ creatorId: "x", side: "aff", vsAi: false }, NOW - 5) };
    const b = { id: "b", state: createDrill({ creatorId: "y", side: "aff", vsAi: false }, NOW - 5) };
    expect(pickPartnerDrill([a, b], "bob", "neg", NOW)?.id).toBe("a");
    expect(pickPartnerDrill([a, b], "bob", "neg", NOW, new Set(["x", "y"]))).toBeNull();
  });
});

describe("applyDrillMove", () => {
  it("refuses a stranger whatever the action", () => {
    for (const action of DRILL_ACTIONS) {
      expect(applyDrillMove(waiting(), "mallory", action, NOW, TEXT)).toEqual({ ok: false, status: 403, error: "You are not in this drill." });
    }
  });

  it("refuses moves on a finished drill", () => {
    const judging = { ...paired(), status: "judging" as const, creatorText: "a", partnerText: "b" };
    expect(applyDrillMove(judging, "alice", "submit", NOW, TEXT)).toEqual({ ok: false, status: 409, error: "This drill is over." });
    expect(applyDrillMove({ ...judging, status: "complete" }, "bob", "coach", NOW, TEXT)).toMatchObject({ ok: false, status: 409, error: "This drill is over." });
  });

  it("tells the other human when a submit sends the drill to the judge, but not the AI", () => {
    const first = applyDrillMove(paired(), "alice", "submit", NOW, TEXT);
    expect(first).toMatchObject({ ok: true, notify: [] });
    const second = applyDrillMove((first as { next: DrillState }).next, "bob", "submit", NOW, `  ${TEXT}  `);
    expect(second).toMatchObject({ ok: true, notify: ["alice"] });
    expect((second as { next: DrillState }).next).toMatchObject({ status: "judging", partnerText: TEXT });

    const ai = { ...vsAi(), partnerText: "AI speech" };
    const result = applyDrillMove(ai, "alice", "submit", NOW, TEXT);
    expect(result).toMatchObject({ ok: true, notify: [] });
    expect((result as { next: DrillState }).next.status).toBe("judging");
  });

  it("keeps a waiting drill waiting after the starter submits", () => {
    const result = applyDrillMove(waiting(), "alice", "submit", NOW, TEXT);
    expect((result as { next: DrillState }).next.status).toBe("waiting");
  });

  it("validates the coach draft: not yet submitted, long enough, short enough, within the cap", () => {
    expect(applyDrillMove({ ...vsAi(), creatorText: TEXT }, "alice", "coach", NOW, TEXT)).toMatchObject({ ok: false, status: 409, error: "Your rebuttal is already in." });
    expect(applyDrillMove(vsAi(), "alice", "coach", NOW)).toMatchObject({ ok: false, status: 400 });
    expect(applyDrillMove(vsAi(), "alice", "coach", NOW, "  too short  ")).toMatchObject({ ok: false, status: 400, error: "Write a little of your rebuttal first, then ask the coach." });
    expect(applyDrillMove(vsAi(), "alice", "coach", NOW, "x".repeat(MAX_REBUTTAL_LENGTH + 1))).toMatchObject({ ok: false, status: 400, error: "That draft is too long." });
    expect(applyDrillMove(vsAi(), "alice", "coach", NOW, "x".repeat(20))).toMatchObject({ ok: true });
  });

  it("counts coach requests per side independently", () => {
    let state = paired("aff");
    const coach = (who: string) => {
      const result = applyDrillMove(state, who, "coach", NOW, TEXT);
      if (result.ok) state = result.next;
      return result;
    };
    for (let i = 0; i < MAX_COACH_USES; i++) expect(coach("alice").ok).toBe(true);
    expect(coach("alice")).toMatchObject({ ok: false, status: 429, error: `You've used all ${MAX_COACH_USES} coach requests on this drill.` });
    expect(coach("bob").ok).toBe(true);
    expect(state).toMatchObject({ creatorCoachUses: MAX_COACH_USES, partnerCoachUses: 1 });
  });

  it("only the starter may switch to the AI, and only while waiting", () => {
    expect(applyDrillMove(paired(), "bob", "use_ai", NOW)).toMatchObject({ ok: false, status: 403 });
    expect(applyDrillMove(paired(), "alice", "use_ai", NOW)).toMatchObject({ ok: false, status: 409, error: "A partner already took the other side." });
    const result = applyDrillMove(waiting(), "alice", "use_ai", NOW);
    expect(result).toMatchObject({ ok: true, next: { partnerId: AI_PARTNER_ID, status: "writing" }, notify: [] });
  });

  it("only the starter may cancel, and cancelling stamps the time", () => {
    expect(applyDrillMove(paired(), "bob", "cancel", NOW)).toMatchObject({ ok: false, status: 403 });
    expect(applyDrillMove(vsAi(), "alice", "cancel", NOW)).toMatchObject({ ok: false, status: 409 });
    expect(applyDrillMove(waiting(), "alice", "cancel", NOW + 9)).toMatchObject({ ok: true, next: { status: "cancelled", completedAt: NOW + 9 } });
  });
});

describe("availableDrillMoves", () => {
  it("offers each player the moves they can actually make", () => {
    expect(availableDrillMoves(waiting(), "alice", NOW)).toEqual(["submit", "coach", "use_ai", "cancel"]);
    expect(availableDrillMoves(paired(), "alice", NOW)).toEqual(["submit", "coach"]);
    expect(availableDrillMoves(paired(), "bob", NOW)).toEqual(["submit", "coach"]);
    expect(availableDrillMoves(waiting(), "mallory", NOW)).toEqual([]);
    expect(availableDrillMoves({ ...paired(), creatorText: TEXT }, "alice", NOW)).toEqual([]);
    expect(availableDrillMoves({ ...waiting(), status: "complete" }, "alice", NOW)).toEqual([]);
  });
});

describe("AI partner", () => {
  it("owes its rebuttal only in an open drill against the AI", () => {
    expect(aiOwesRebuttal(vsAi())).toBe(true);
    expect(aiOwesRebuttal(paired())).toBe(false);
    expect(aiOwesRebuttal({ ...vsAi(), partnerText: "done" })).toBe(false);
    expect(aiOwesRebuttal({ ...vsAi(), status: "cancelled" })).toBe(false);
  });

  it("puts the AI's rebuttal on the other side, and refuses empty or unowed ones", () => {
    expect(applyAiRebuttal(vsAi("aff"), "   ")).toBeNull();
    expect(applyAiRebuttal(paired(), "text")).toBeNull();
    expect(applyAiRebuttal({ ...vsAi(), partnerText: "x" }, "again")).toBeNull();
    expect(applyAiRebuttal(vsAi("aff"), "  Neg speech ")).toMatchObject({ partnerText: "Neg speech", status: "writing" });
    expect(applyAiRebuttal(vsAi("neg"), "Aff speech")).toMatchObject({ partnerText: "Aff speech" });
    expect(applyAiRebuttal({ ...vsAi(), creatorText: TEXT }, "Neg speech")?.status).toBe("judging");
  });

  it("records a decision only on a drill that is being judged", () => {
    expect(applyDrillDecision(vsAi(), "aff", NOW)).toBeNull();
    expect(applyDrillDecision({ ...vsAi(), status: "complete" }, "aff", NOW)).toBeNull();
    expect(applyDrillDecision({ ...vsAi(), status: "judging" }, "aff", NOW + 1)).toMatchObject({ status: "complete", winnerSide: "aff", completedAt: NOW + 1 });
  });
});

describe("validation", () => {
  const valid = { playlistId: "policy-finals", videoId: "_XU92LHHk2Y", side: "aff", partner: "partner" };

  it("recognises sides and statuses", () => {
    expect(isDrillSide("neg")).toBe(true);
    expect(isDrillSide("both")).toBe(false);
    for (const status of ["waiting", "writing", "judging", "complete", "cancelled"]) expect(isDrillStatus(status)).toBe(true);
    expect(isDrillStatus("open")).toBe(false);
    expect(isDrillStatus(null)).toBe(false);
  });

  it("explains each way a new drill can be malformed", () => {
    expect(parseNewRebuttalDrill(null)).toEqual({ ok: false, error: "Invalid drill." });
    expect(parseNewRebuttalDrill("drill")).toEqual({ ok: false, error: "Invalid drill." });
    expect(parseNewRebuttalDrill({ ...valid, playlistId: 4 })).toEqual({ ok: false, error: "Pick a video from a playlist." });
    expect(parseNewRebuttalDrill({ ...valid, videoId: undefined })).toEqual({ ok: false, error: "Pick a video from a playlist." });
    expect(parseNewRebuttalDrill({ ...valid, playlistId: "nope" })).toEqual({ ok: false, error: "That video isn't on this playlist." });
    expect(parseNewRebuttalDrill({ ...valid, side: "both" })).toEqual({ ok: false, error: "Pick Aff or Neg." });
    expect(parseNewRebuttalDrill({ ...valid, partner: "robot" })).toEqual({ ok: false, error: "Pick a partner or the AI." });
  });

  it("returns the video with an accepted drill", () => {
    const parsed = parseNewRebuttalDrill(valid);
    expect(parsed.ok && parsed.value.video.videoId).toBe("_XU92LHHk2Y");
    expect(parsed.ok && parsed.value).toMatchObject({ playlistId: "policy-finals", side: "aff", partner: "partner" });
  });

  it("validates drill updates", () => {
    expect(parseRebuttalDrillUpdate(null)).toEqual({ ok: false, error: "Invalid update." });
    expect(parseRebuttalDrillUpdate({})).toEqual({ ok: false, error: "Unknown action." });
    expect(parseRebuttalDrillUpdate({ action: 3 })).toEqual({ ok: false, error: "Unknown action." });
    expect(parseRebuttalDrillUpdate({ action: "coach", text: 5 })).toEqual({ ok: false, error: "The text must be a string." });
    expect(parseRebuttalDrillUpdate({ action: "cancel" })).toEqual({ ok: true, value: { action: "cancel" } });
    expect(parseRebuttalDrillUpdate({ action: "coach", text: "draft" })).toEqual({ ok: true, value: { action: "coach", text: "draft" } });
  });
});

describe("playlist lookups", () => {
  it("finds playlists and videos only where they belong", () => {
    const playlist = REBUTTAL_PLAYLISTS[0]!;
    expect(findPlaylist(playlist.id)).toBe(playlist);
    expect(findPlaylist("missing")).toBeUndefined();
    expect(findPlaylistVideo(playlist.id, playlist.videos[3]!.videoId)).toBe(playlist.videos[3]);
    expect(findPlaylistVideo(playlist.id, "not-a-video")).toBeUndefined();
    expect(findPlaylistVideo("missing", playlist.videos[0]!.videoId)).toBeUndefined();
  });

  it("labels every level, and titles videos with their season unless it is unknown", () => {
    expect(PLAYLIST_LEVEL_LABELS).toEqual({ novice: "Novice / JV", varsity: "Varsity", college: "College" });
    const titles = REBUTTAL_PLAYLISTS.flatMap((playlist) => playlist.videos);
    for (const video of titles) {
      expect(video.title.startsWith(video.season > 0 ? `${video.season} ` : video.tournament)).toBe(true);
      expect(video.title).toContain(`${video.affTeam} vs ${video.negTeam}`);
    }
    expect(titles.some((video) => video.lastRebuttal)).toBe(true);
    expect(titles.every((video) => !("lastRebuttal" in video) || Boolean(video.lastRebuttal))).toBe(true);
  });
});

describe("progress edge cases", () => {
  const seat = (side: "aff" | "neg", submitted: boolean) => ({ side, person: null, submitted, recorded: false, text: null, coachLeft: 3 });
  const drill = (extra: Partial<RebuttalDrill>): RebuttalDrill => ({
    id: "d",
    playlistId: "p",
    videoId: "v1",
    format: "policy",
    topic: "t",
    speech: "2AR",
    status: "writing",
    vsAi: true,
    viewerSide: "aff",
    aff: seat("aff", true),
    neg: seat("neg", false),
    winnerSide: null,
    decision: "",
    moves: [],
    createdAt: 1,
    updatedAt: 1,
    completedAt: null,
    ...extra,
  });
  const playlist = (videoIds: string[]): RebuttalPlaylist => ({
    id: "p",
    title: "P",
    description: "",
    formatLabel: "Policy",
    level: "varsity",
    style: "Finals",
    emoji: "x",
    videos: videoIds.map((videoId) => ({ videoId, title: videoId, format: "policy", tournament: "T", round: "R", season: 1, affTeam: "A", negTeam: "N" })),
  });

  it("filters done videos by playlist and uses the viewer's own seat", () => {
    const drills = [
      drill({ id: "1", videoId: "a" }),
      drill({ id: "2", videoId: "b", playlistId: "other" }),
      drill({ id: "3", videoId: "c", viewerSide: "neg", neg: seat("neg", true), aff: seat("aff", false) }),
      drill({ id: "4", videoId: "d", viewerSide: "neg" }),
    ];
    const all = doneVideos(drills);
    expect([...all.aff].sort()).toEqual(["a", "b"]);
    expect([...all.neg]).toEqual(["c"]);
    expect([...doneVideos(drills, "p").aff]).toEqual(["a"]);
  });

  it("reports an empty playlist as 0 percent and ignores drills on videos it doesn't hold", () => {
    expect(playlistProgress(playlist([]), [drill({})])).toMatchObject({ total: 0, done: 0, percent: 0, wins: 0 });
    const progress = playlistProgress(playlist(["a", "b", "c"]), [drill({ videoId: "a" }), drill({ id: "x", videoId: "zzz" })]);
    expect(progress).toMatchObject({ total: 3, done: 1, bothSides: 0, affDone: 1, negDone: 0, percent: 33 });
    expect([...progress.doneBySide.aff]).toEqual(["a"]);
  });

  it("only counts a win when the viewer's side won a judged drill", () => {
    const list = playlist(["a", "b", "c"]);
    const drills = [
      drill({ id: "1", videoId: "a", status: "complete", winnerSide: "aff" }),
      drill({ id: "2", videoId: "b", status: "complete", winnerSide: "neg" }),
      drill({ id: "3", videoId: "c", status: "judging", winnerSide: "aff" }),
    ];
    expect(playlistProgress(list, drills).wins).toBe(1);
  });

  it("walks every rank boundary", () => {
    for (const [index, rank] of REBUTTAL_RANKS.entries()) {
      expect(rebuttalRank(rank.min).rank.title).toBe(rank.title);
      if (rank.min > 0) expect(rebuttalRank(rank.min - 1).rank.title).toBe(REBUTTAL_RANKS[index - 1]!.title);
    }
    expect(rebuttalRank(34)).toMatchObject({ rank: { title: "Varsity" }, next: { title: "Bid Debater" }, toNext: 95 });
    expect(rebuttalRank(200).toNext).toBe(100);
  });

  it("totals rebuttals across playlists, zero for none", () => {
    expect(totalRebuttals([])).toBe(0);
    expect(totalRebuttals([{ affDone: 2, negDone: 3 }, { affDone: 1, negDone: 0 }] as never)).toBe(6);
  });
});

describe("prompts", () => {
  const video = {
    title: "2019 TOC Finals — A vs B",
    tournament: "TOC",
    round: "Finals",
    affTeam: "Alpha AA",
    negTeam: "Beta BB",
    lastRebuttal: "Capitalism K",
  };

  it("names the last rebuttal for every format and side", () => {
    const expected: Record<string, [string, string]> = {
      policy: ["2AR", "2NR"],
      ndt: ["2AR", "2NR"],
      ld: ["2AR", "NR"],
      parli: ["PMR", "LOR"],
      worlds: ["Proposition reply", "Opposition reply"],
    };
    for (const [format, [aff, neg]] of Object.entries(expected)) {
      expect(lastRebuttalName(format as never, "aff")).toBe(aff);
      expect(lastRebuttalName(format as never, "neg")).toBe(neg);
    }
    expect(lastRebuttalName("pf", "neg")).toContain("second speaking team");
    expect(lastRebuttalName("chess" as never, "neg")).toBe("Negative rebuttal");
    expect(lastRebuttalName("chess" as never, "aff")).toBe("Affirmative rebuttal");
  });

  it("builds the AI partner prompt for the right side, with the round's facts", () => {
    const prompt = aiRebuttalPrompt({ format: "policy", video }, "aff");
    expect(prompt).toContain("2AR for the Affirmative");
    expect(prompt).toContain("Alpha AA");
    expect(prompt).toContain("Beta BB");
    expect(prompt).toContain("going for: Capitalism K");
    expect(prompt).toContain("not a transcript");
    expect(prompt).toContain("under 400 words");
  });

  it("omits the recorded last rebuttal when the library has none", () => {
    const { lastRebuttal: _ignored, ...bare } = video;
    expect(aiRebuttalPrompt({ format: "ld", video: bare }, "neg")).not.toContain("going for");
  });

  it("puts both rebuttals, trimmed and labelled, in the judge prompt", () => {
    const prompt = drillJudgePrompt({ format: "policy", video }, "  aff speech ", "  neg speech\n");
    expect(prompt).toContain("### Affirmative — 2AR\naff speech\n");
    expect(prompt).toContain("### Negative — 2NR\nneg speech\n");
    expect(prompt).toContain("never the people");
  });

  it("includes the student's trimmed draft in the coach prompt", () => {
    const prompt = coachPrompt({ format: "pf", video }, "aff", "  my draft  ");
    expect(prompt).toContain("Final Focus (first speaking team)");
    expect(prompt).toContain("The student's draft:\nmy draft\n");
    expect(prompt).toContain("without rewriting the speech");
  });
});
