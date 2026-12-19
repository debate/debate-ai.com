// @vitest-environment jsdom
/**
 * @fileoverview `?judge=` deep links into the Judge Profiles roster — the
 * link Settings → Saved data → **Judge Profiles** → **Manage** uses for each
 * profile (`buildJudgeProfileOpenHref`), handed to the panel as
 * `linkedJudgeId`. The named judge's row is outlined, marked `aria-current`
 * and scrolled into view once (also when it only arrives with the account's
 * tool-record pull); a judge that isn't on this device shows a note instead.
 */

import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";
import {
  beginToolRecordPull,
  markToolRecordCollectionPulled,
  resetToolRecordPull,
} from "@debate-ai/research-evidence/src/account-sync/tool-record-pull-state";

import { JudgeProfilesPanel } from "../src/panels/JudgeProfilesPanel";
import type { JudgeProfile } from "../src/judge/judge-profile";
import {
  JUDGE_PROFILES_PAGE_HREF,
  JUDGE_PROFILE_ID_MAX,
  JUDGE_PROFILE_LINK_PARAM,
  JUDGE_ROUND_LINK_PARAM,
  buildJudgeProfileOpenHref,
  buildJudgeRoundOpenHref,
  parseJudgeProfileLinkId,
  parseJudgeRoundLinkId,
} from "../src/state/judgeProfileLinks";
import type { JudgeRoundRecordEntry } from "../src/state/judgeRoundRecords";
import * as pkg from "../src/index";
import { flush, mount, type Mounted } from "./helpers/mount";

const profile = (judgeId: string, roundsJudged = 1): JudgeProfile =>
  ({
    judgeId,
    roundsJudged,
    tournamentsJudged: 1,
    sideBias: { affWins: roundsJudged, negWins: 0, affWinRate: 1, negWinRate: 0, hasNotableSideBias: false },
    avgSpeakerPoints: { aff: 28, neg: 27.5, overall: 27.75 },
    speedTolerance: null,
    avgPaceWpm: null,
    theoryReceptiveness: null,
    theoryWinRate: null,
    roundsWithTheoryRaised: 0,
    mostCommonParadigm: null,
    mostCommonParadigmConfidence: null,
  }) as unknown as JudgeProfile;

let view: Mounted | undefined;
const scrolled: Element[] = [];

async function open(linkedJudgeId: string | null | undefined, profiles: JudgeProfile[]) {
  localStorage.setItem("judgeProfiles", JSON.stringify(profiles));
  view = await mount(<JudgeProfilesPanel linkedJudgeId={linkedJudgeId} />);
}

/** The roster row whose judge cell (second column) is `judgeId`. */
const row = (judgeId: string) =>
  [...document.querySelectorAll("tbody tr")].find((el) => el.querySelectorAll("td")[1]?.textContent === judgeId) ??
  null;

const linkedNote = () =>
  [...document.querySelectorAll('[role="status"]')].find((el) => el.textContent?.includes("judge profile")) ?? null;

beforeEach(() => {
  localStorage.clear();
  resetToolRecordPull();
  scrolled.length = 0;
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled.push(this);
  };
});

afterEach(async () => {
  await view?.unmount();
  view = undefined;
  resetToolRecordPull();
  localStorage.clear();
});

describe("judge profile links", () => {
  it("builds the Judges tab link with the judge id encoded", () => {
    expect(JUDGE_PROFILE_LINK_PARAM).toBe("judge");
    expect(JUDGE_PROFILES_PAGE_HREF).toBe("/research?section=judges");
    expect(buildJudgeProfileOpenHref("Jane Smith")).toBe("/research?section=judges&judge=Jane%20Smith");
    expect(buildJudgeProfileOpenHref("a&b#c/d")).toBe("/research?section=judges&judge=a%26b%23c%2Fd");
  });

  it("accepts a trimmed, bounded id without control characters", () => {
    expect(parseJudgeProfileLinkId(" Jane Smith ")).toBe("Jane Smith");
    expect(parseJudgeProfileLinkId("x".repeat(JUDGE_PROFILE_ID_MAX))).toBe("x".repeat(JUDGE_PROFILE_ID_MAX));
    for (const value of [undefined, null, 42, {}, "", "   ", "a\nb", "a\u007fb", "x".repeat(JUDGE_PROFILE_ID_MAX + 1)]) {
      expect(parseJudgeProfileLinkId(value), JSON.stringify(value) ?? "undefined").toBeNull();
    }
  });

  it("is exported from the package entry", () => {
    expect(pkg.JUDGE_PROFILE_LINK_PARAM).toBe(JUDGE_PROFILE_LINK_PARAM);
    expect(pkg.buildJudgeProfileOpenHref).toBe(buildJudgeProfileOpenHref);
    expect(pkg.parseJudgeProfileLinkId).toBe(parseJudgeProfileLinkId);
  });
});

describe("JudgeProfilesPanel linkedJudgeId", () => {
  it("outlines, marks and scrolls to the linked judge's row only", async () => {
    await open("Lee", [profile("Smith", 3), profile("Lee", 2), profile("Park")]);
    const linked = row("Lee")!;
    expect(linked.getAttribute("aria-current")).toBe("true");
    expect(linked.hasAttribute("data-linked")).toBe(true);
    expect(linked.className).toContain("ring-2");
    expect(scrolled).toEqual([linked]);
    for (const other of [row("Smith")!, row("Park")!]) {
      expect(other.hasAttribute("aria-current")).toBe(false);
      expect(other.className).not.toContain("ring-2");
    }
    expect(linkedNote()).toBeNull();
  });

  it("matches a trimmed judge id with spaces and symbols", async () => {
    await open(" O'Neil & Co #1 ", [profile("O'Neil & Co #1")]);
    expect(row("O'Neil & Co #1")!.getAttribute("aria-current")).toBe("true");
  });

  it("ignores a blank or malformed id", async () => {
    await open("a\u0000b", [profile("Smith")]);
    expect(document.querySelector('[aria-current="true"]')).toBeNull();
    expect(linkedNote()).toBeNull();
    expect(scrolled).toEqual([]);
  });

  it("says so when the linked judge isn't on this device and the account wasn't checked", async () => {
    await open("Missing", [profile("Smith")]);
    expect(linkedNote()?.textContent).toContain(
      "no judge profile for Missing on this device, and your account couldn't be checked",
    );
    expect(row("Smith")!.hasAttribute("aria-current")).toBe(false);
    expect(scrolled).toEqual([]);
  });

  it("shows the note above the empty state when there are no profiles at all", async () => {
    await open("Missing", []);
    expect(linkedNote()).not.toBeNull();
    expect(document.body.textContent).toContain("No judge profiles yet.");
  });

  it("waits for the account pull, then finds a judge that arrives with it", async () => {
    beginToolRecordPull();
    await open("Remote", [profile("Smith")]);
    expect(linkedNote()?.textContent).toContain("Looking for Remote's judge profile");
    expect(scrolled).toEqual([]);

    await flush(() => {
      const merged = JSON.stringify([profile("Smith"), profile("Remote")]);
      localStorage.setItem("judgeProfiles", merged);
      window.dispatchEvent(new StorageEvent("storage", { key: "judgeProfiles", newValue: merged }));
      markToolRecordCollectionPulled("judgeProfiles", true);
    });

    const linked = row("Remote")!;
    expect(linked.getAttribute("aria-current")).toBe("true");
    expect(scrolled).toEqual([linked]);
    expect(linkedNote()).toBeNull();
  });

  it("says the account was checked when the pull finished without the judge", async () => {
    beginToolRecordPull();
    await open("Gone", [profile("Smith")]);
    await flush(() => {
      markToolRecordCollectionPulled("judgeProfiles", true);
    });
    expect(linkedNote()?.textContent).toContain("on this device or in your account");
  });

  it("does nothing without a linked id", async () => {
    await open(undefined, [profile("Smith")]);
    expect(document.querySelector('[aria-current="true"]')).toBeNull();
    expect(linkedNote()).toBeNull();
    expect(scrolled).toEqual([]);
  });
});

const loggedRound = (id: string, judgeId = "Smith", tournamentName = "Glenbrooks"): JudgeRoundRecordEntry =>
  ({
    id,
    judgeId,
    tournamentName,
    date: "2026-11-14",
    division: "VPF",
    winningSide: "aff",
    affSpeakerPoints: 28.5,
    negSpeakerPoints: 28,
    theoryArgumentRaised: false,
    theoryArgumentWon: false,
  }) as JudgeRoundRecordEntry;

/** The "Logged rounds" row whose tournament cell (second column) is `tournamentName`. */
const roundRow = (tournamentName: string) =>
  [...document.querySelectorAll("tbody tr")].find(
    (el) => el.querySelectorAll("td")[1]?.textContent === tournamentName && el.querySelectorAll("td").length === 6,
  ) ?? null;

const roundNote = () =>
  [...document.querySelectorAll('[role="status"]')].find((el) => el.textContent?.includes("judged round")) ?? null;

async function openRound(linkedJudgeRoundId: string | null | undefined, rounds: JudgeRoundRecordEntry[]) {
  localStorage.setItem("judgeRoundRecords", JSON.stringify(rounds));
  localStorage.setItem("judgeProfiles", JSON.stringify([profile("Smith", rounds.length)]));
  view = await mount(<JudgeProfilesPanel linkedJudgeRoundId={linkedJudgeRoundId} />);
}

describe("judge round links", () => {
  it("builds the Judges tab link with the round id encoded", () => {
    expect(JUDGE_ROUND_LINK_PARAM).toBe("judgeRound");
    expect(buildJudgeRoundOpenHref("r-1")).toBe("/research?section=judges&judgeRound=r-1");
    expect(buildJudgeRoundOpenHref("a&b#c")).toBe("/research?section=judges&judgeRound=a%26b%23c");
  });

  it("accepts the same ids a judge link does", () => {
    expect(parseJudgeRoundLinkId(" r-1 ")).toBe("r-1");
    for (const value of [undefined, 7, "", " ", "a\tb", "x".repeat(JUDGE_PROFILE_ID_MAX + 1)]) {
      expect(parseJudgeRoundLinkId(value), String(value)).toBeNull();
    }
  });

  it("is exported from the package entry", () => {
    expect(pkg.JUDGE_ROUND_LINK_PARAM).toBe(JUDGE_ROUND_LINK_PARAM);
    expect(pkg.buildJudgeRoundOpenHref).toBe(buildJudgeRoundOpenHref);
    expect(pkg.parseJudgeRoundLinkId).toBe(parseJudgeRoundLinkId);
  });
});

describe("JudgeProfilesPanel linkedJudgeRoundId", () => {
  it("outlines, marks and scrolls to the linked logged round only", async () => {
    await openRound(" r-2 ", [loggedRound("r-1", "Smith", "Glenbrooks"), loggedRound("r-2", "Smith", "TOC")]);
    const linked = roundRow("TOC")!;
    expect(linked.getAttribute("aria-current")).toBe("true");
    expect(linked.hasAttribute("data-linked")).toBe(true);
    expect(linked.className).toContain("ring-2");
    expect(scrolled).toEqual([linked]);
    const other = roundRow("Glenbrooks")!;
    expect(other.hasAttribute("aria-current")).toBe(false);
    expect(other.className).not.toContain("ring-2");
    expect(roundNote()).toBeNull();
  });

  it("ignores a malformed id", async () => {
    await openRound("a\u0000b", [loggedRound("r-1")]);
    expect(document.querySelector('[aria-current="true"]')).toBeNull();
    expect(roundNote()).toBeNull();
    expect(scrolled).toEqual([]);
  });

  it("says so when the round isn't on this device and the account wasn't checked", async () => {
    await openRound("gone", [loggedRound("r-1")]);
    expect(roundNote()?.textContent).toContain("isn't on this device, and your account couldn't be checked");
    expect(scrolled).toEqual([]);
  });

  it("shows the note even with no logged rounds at all", async () => {
    await openRound("gone", []);
    expect(roundNote()).not.toBeNull();
  });

  it("waits for the account pull, then finds a round that arrives with it", async () => {
    beginToolRecordPull();
    await openRound("r-9", [loggedRound("r-1")]);
    expect(roundNote()?.textContent).toContain("Looking for the linked judged round");
    expect(scrolled).toEqual([]);

    await flush(() => {
      const merged = JSON.stringify([loggedRound("r-1"), loggedRound("r-9", "Smith", "Harvard")]);
      localStorage.setItem("judgeRoundRecords", merged);
      window.dispatchEvent(new StorageEvent("storage", { key: "judgeRoundRecords", newValue: merged }));
      markToolRecordCollectionPulled("judgeRoundRecords", true);
    });

    const linked = roundRow("Harvard")!;
    expect(linked.getAttribute("aria-current")).toBe("true");
    expect(scrolled).toEqual([linked]);
    expect(roundNote()).toBeNull();
  });

  it("says the account was checked when the pull finished without the round", async () => {
    beginToolRecordPull();
    await openRound("gone", [loggedRound("r-1")]);
    await flush(() => {
      markToolRecordCollectionPulled("judgeRoundRecords", true);
    });
    expect(roundNote()?.textContent).toContain("isn't on this device or in your account");
  });
});
