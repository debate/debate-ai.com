/**
 * @fileoverview Judge Pool edge cases: validation type errors and limits, the
 * hire-action rule table, calendar helpers, and tournament logo lookup.
 */
import { describe, expect, it } from "vite-plus/test";

import { filterJudgePool } from "../../src/judge-pool/filter";
import { addDays, isoDay, isUpcomingWeekend, weekendLabel, weekendRangeLabel } from "../../src/judge-pool/season-calendar";
import { getTournamentBadge, getTournamentLogo, TOURNAMENT_LOGO_MAP } from "../../src/judge-pool/tournament-logo-map";
import { DEFAULT_JUDGE_LISTING, type JudgePoolEntry } from "../../src/judge-pool/types";
import {
  applyHireAction,
  availableHireActions,
  isPracticeFormatId,
  isUsState,
  parseHireAction,
  parseHireId,
  parseHireRequest,
  parseJudgeListing,
  readStoredList,
} from "../../src/judge-pool/validation";

const TODAY = "2026-10-12";
const base = { active: true, weekends: ["2026-10-17"], states: ["CA"], formats: ["ld"], canTravel: false, philosophy: "" };

describe("parseJudgeListing edge cases", () => {
  it("treats a missing body as an inactive-free draft that must pick weekends", () => {
    expect(parseJudgeListing(undefined, TODAY)).toEqual({ ok: false, error: "Pick at least one weekend you can judge." });
    expect(parseJudgeListing(null, TODAY)).toEqual({ ok: false, error: "Pick at least one weekend you can judge." });
  });

  it("rejects lists that are not lists of strings", () => {
    expect(parseJudgeListing({ ...base, weekends: "2026-10-17" }, TODAY)).toEqual({ ok: false, error: "Weekends must be a list." });
    expect(parseJudgeListing({ ...base, states: [1] }, TODAY)).toEqual({ ok: false, error: "States must be a list." });
    expect(parseJudgeListing({ ...base, formats: {} }, TODAY)).toEqual({ ok: false, error: "Formats must be a list." });
  });

  it("names the first weekend that is not on the circuit calendar", () => {
    expect(parseJudgeListing({ ...base, weekends: ["2026-10-17", "2026-10-18"] }, TODAY)).toEqual({
      ok: false,
      error: "2026-10-18 is not a weekend on the circuit calendar.",
    });
  });

  it("caps the number of states, and rejects unknown formats by name", () => {
    expect(parseJudgeListing({ ...base, states: ["CA", "NY", "TX", "FL", "WA", "OR"] }, TODAY)).toEqual({
      ok: false,
      error: "List up to 5 states.",
    });
    expect(parseJudgeListing({ ...base, formats: ["chess"] }, TODAY)).toEqual({ ok: false, error: "Unknown format: chess." });
  });

  it("validates the philosophy as text under its limit", () => {
    expect(parseJudgeListing({ ...base, philosophy: 5 }, TODAY)).toEqual({
      ok: false,
      error: "Your judge philosophy must be text.",
    });
    expect(parseJudgeListing({ ...base, philosophy: "x".repeat(4001) }, TODAY)).toEqual({
      ok: false,
      error: "Your judge philosophy is limited to 4000 characters.",
    });
  });

  it("de-duplicates, requires a format while active, and reads canTravel strictly", () => {
    expect(parseJudgeListing({ ...base, formats: [] }, TODAY)).toEqual({
      ok: false,
      error: "Pick at least one format you judge.",
    });
    expect(parseJudgeListing({ ...base, weekends: ["2026-10-17", "2026-10-17"], canTravel: "yes", philosophy: null }, TODAY)).toEqual({
      ok: true,
      value: { ...base, weekends: ["2026-10-17"], canTravel: false, philosophy: "" },
    });
    expect(parseJudgeListing({ ...base, canTravel: true }, TODAY)).toMatchObject({ ok: true, value: { canTravel: true } });
  });

  it("lets an unlisted draft be saved half-filled but still checks what is filled", () => {
    expect(parseJudgeListing({ active: false, states: ["XX"] }, TODAY)).toEqual({ ok: false, error: "Unknown state: XX." });
    expect(parseJudgeListing({ active: false, formats: ["ld"] }, TODAY)).toMatchObject({ ok: true, value: { active: false } });
  });
});

describe("stored lists and type guards", () => {
  it("reads null or non-array JSON as empty", () => {
    expect(readStoredList(null, isUsState)).toEqual([]);
    expect(readStoredList('{"a":1}', isUsState)).toEqual([]);
    expect(readStoredList('["NY","NY","CA"]', isUsState)).toEqual(["NY", "CA"]);
  });

  it("recognises states and formats", () => {
    expect(isUsState("TX")).toBe(true);
    expect(isUsState("tx")).toBe(false);
    expect(isUsState(7)).toBe(false);
    expect(isPracticeFormatId("ld")).toBe(true);
    expect(isPracticeFormatId("chess")).toBe(false);
    expect(isPracticeFormatId(undefined)).toBe(false);
  });
});

describe("parseHireRequest edge cases", () => {
  const request = { judgeId: "judge-1", tournamentName: "Bay Area", weekend: "2026-10-17", offer: "", message: "" };

  it("needs a judge, and a weekend that is on the calendar and still ahead", () => {
    expect(parseHireRequest(undefined, TODAY)).toEqual({ ok: false, error: "Pick a judge to hire." });
    expect(parseHireRequest({ ...request, judgeId: 3 }, TODAY)).toEqual({ ok: false, error: "Pick a judge to hire." });
    expect(parseHireRequest({ ...request, weekend: "2026-10-18" }, TODAY)).toEqual({
      ok: false,
      error: "Pick one of the judge's upcoming weekends.",
    });
    expect(parseHireRequest({ ...request, weekend: undefined }, TODAY).ok).toBe(false);
  });

  it("validates tournament, offer and message text", () => {
    expect(parseHireRequest({ ...request, tournamentName: "" }, TODAY)).toEqual({
      ok: false,
      error: "Name the tournament you're hiring for.",
    });
    expect(parseHireRequest({ ...request, tournamentName: 4 }, TODAY)).toEqual({
      ok: false,
      error: "The tournament name must be text.",
    });
    expect(parseHireRequest({ ...request, tournamentName: "x".repeat(121) }, TODAY)).toEqual({
      ok: false,
      error: "The tournament name is limited to 120 characters.",
    });
    expect(parseHireRequest({ ...request, offer: "x".repeat(81) }, TODAY)).toEqual({
      ok: false,
      error: "The pay offer is limited to 80 characters.",
    });
    expect(parseHireRequest({ ...request, message: "x".repeat(1001) }, TODAY)).toEqual({
      ok: false,
      error: "Your message is limited to 1000 characters.",
    });
    expect(parseHireRequest({ ...request, offer: " $300 ", message: " hi " }, TODAY)).toMatchObject({
      ok: true,
      value: { offer: "$300", message: "hi" },
    });
  });

  it("reads hire actions and ids defensively", () => {
    expect(parseHireAction(null)).toEqual({ ok: false, error: "Unknown action." });
    expect(parseHireAction({ action: 4 })).toEqual({ ok: false, error: "Unknown action." });
    for (const action of ["accept", "decline", "cancel"]) expect(parseHireAction({ action })).toEqual({ ok: true, value: action });
    expect(parseHireId(undefined)).toEqual({ ok: false, error: "That is not a hire request." });
    expect(parseHireId("0f8fad5b-d9cb-469f-a165-70867728950")).toMatchObject({ ok: false });
  });
});

describe("applyHireAction rule table", () => {
  const state = (status: "pending" | "accepted" | "declined" | "cancelled") => ({ status, organizerId: "org", judgeId: "judge" });

  it("lets only the judge answer, and only while pending", () => {
    expect(applyHireAction(state("pending"), "judge", "decline")).toEqual({ ok: true, status: "declined" });
    expect(applyHireAction(state("pending"), "org", "decline")).toEqual({
      ok: false,
      code: 403,
      error: "Only the judge can answer a hire request.",
    });
    expect(applyHireAction(state("accepted"), "judge", "accept")).toEqual({
      ok: false,
      code: 409,
      error: "That request has already been answered.",
    });
  });

  it("cancels: organizer while pending, either side once accepted, nobody when closed", () => {
    expect(applyHireAction(state("pending"), "org", "cancel")).toEqual({ ok: true, status: "cancelled" });
    expect(applyHireAction(state("pending"), "judge", "cancel")).toEqual({
      ok: false,
      code: 403,
      error: "Decline the request instead.",
    });
    expect(applyHireAction(state("accepted"), "judge", "cancel")).toEqual({ ok: true, status: "cancelled" });
    expect(applyHireAction(state("accepted"), "org", "cancel")).toEqual({ ok: true, status: "cancelled" });
    for (const closed of ["declined", "cancelled"] as const) {
      expect(applyHireAction(state(closed), "org", "cancel")).toEqual({
        ok: false,
        code: 409,
        error: "That request is already closed.",
      });
    }
  });

  it("refuses strangers outright, and offers them no actions", () => {
    expect(applyHireAction(state("pending"), "stranger", "accept")).toEqual({
      ok: false,
      code: 403,
      error: "That hire request isn't yours.",
    });
    expect(availableHireActions(state("accepted"), "stranger")).toEqual([]);
  });
});

describe("filterJudgePool with no filter", () => {
  const entry = (id: string, updatedAt: number): JudgePoolEntry => ({
    ...DEFAULT_JUDGE_LISTING,
    judge: { id, name: id, imageUrl: null },
    updatedAt,
  });

  it("keeps everyone, most recently updated first", () => {
    expect(filterJudgePool([entry("old", 1), entry("new", 9)], {}).map((e) => e.judge.id)).toEqual(["new", "old"]);
    expect(filterJudgePool([], { state: "CA" })).toEqual([]);
  });
});

describe("season calendar helpers", () => {
  it("moves days across month and year boundaries", () => {
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
    expect(addDays("2027-03-01", -1)).toBe("2027-02-28");
  });

  it("gives the UTC day of a date, defaulting to today", () => {
    expect(isoDay(new Date("2026-10-12T23:59:59Z"))).toBe("2026-10-12");
    expect(isoDay()).toBe(new Date().toISOString().slice(0, 10));
  });

  it("keeps a weekend upcoming through its Sunday", () => {
    expect(isUpcomingWeekend("2026-10-17", "2026-10-18")).toBe(true);
    expect(isUpcomingWeekend("2026-10-17", "2026-10-19")).toBe(false);
  });

  it("labels a day that isn't a season weekend without a week prefix", () => {
    expect(weekendLabel("2030-01-05")).toBe("Jan 5–6");
    expect(weekendRangeLabel("2030-01-31")).toBe("Jan 31 – Feb 1");
  });
});

describe("tournament logos", () => {
  const file = (logo: unknown) => String(logo).split("/").slice(-2).join("/");

  it("is null for empty, missing and unknown tournaments", () => {
    for (const name of [undefined, null, "", "Apple Valley", "   ", "Heart of Texas"]) expect(getTournamentLogo(name)).toBeNull();
  });

  it("finds a logo by direct name, ignoring year numbers and generic words", () => {
    expect(file(getTournamentLogo("Harvard Invitational"))).toBe("colleges/harvard.png");
    expect(file(getTournamentLogo("Harvard 2026 (3)"))).toBe("colleges/harvard.png");
    expect(file(getTournamentLogo("TOC"))).toBe("organizations/toc.png");
    expect(getTournamentLogo("Barkley Forum")).toBe(TOURNAMENT_LOGO_MAP["barkley-forum"]);
  });

  it("maps host-school tournaments to the host's logo", () => {
    expect(file(getTournamentLogo("Franklin R. Shirley Classic"))).toBe("colleges/wake-forest.png");
    expect(file(getTournamentLogo("Trevian Invitational"))).toBe("high-schools/new-trier.png");
    expect(file(getTournamentLogo("Emory Open"))).toBe("colleges/emory.png");
    expect(file(getTournamentLogo("The Barkley Special"))).toBe("colleges/emory.png");
  });

  it("maps Montgomery Bell's tournaments however they are spelled", () => {
    for (const name of ["Southern Bell Forum", "Southern-Bell Special", "MBA Round Robin", "Montgomery Bell Academy"]) {
      expect(file(getTournamentLogo(name))).toBe("high-schools/montgomery-bell.png");
    }
  });

  it("maps school names written in several ways", () => {
    const cases: [string, string][] = [
      ["Glenbrooks", "high-schools/glenbrook-north.png"],
      ["Glenbrook South Special Event", "high-schools/glenbrook-south.png"],
      ["Glenbrook North Special Event", "high-schools/glenbrook-north.png"],
      ["St. Marks Round", "high-schools/st-marks-school-of-texas.png"],
      ["Big st-marks weekend", "high-schools/st-marks-school-of-texas.png"],
      ["Harvard westlake Special Event", "high-schools/harvard-westlake.png"],
      ["The College Prep Special Event", "high-schools/college-prep.png"],
      ["The CSU Long Beach Special Event", "colleges/csu-long-beach.png"],
      ["The Cal State Long Beach Special Event", "colleges/csu-long-beach.png"],
      ["The New Trier Special Event", "high-schools/new-trier.png"],
      ["The Strake Special Event", "high-schools/strake-jesuit.png"],
      ["The Western Kentucky Special Event", "colleges/western-kentucky.png"],
      ["The UC Berkeley Special Event", "colleges/uc-berkeley.png"],
      ["Berkeley Special Event", "colleges/uc-berkeley.png"],
    ];
    for (const [name, expected] of cases) expect(file(getTournamentLogo(name)), name).toBe(expected);
  });

  it("badges only Shirley", () => {
    expect(getTournamentBadge("Franklin R. Shirley Classic")).toBe("Shirley");
    expect(getTournamentBadge("shirley")).toBe("Shirley");
    expect(getTournamentBadge("Shirleyton")).toBeNull();
    expect(getTournamentBadge("Barkley")).toBeNull();
    expect(getTournamentBadge(null)).toBeNull();
    expect(getTournamentBadge(undefined)).toBeNull();
    expect(getTournamentBadge("")).toBeNull();
  });
});
