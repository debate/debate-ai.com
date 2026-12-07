/**
 * @fileoverview Pins team-page detection of full debates (both speech docs)
 * and caselist round-video hrefs — mirrors server `isOpenFullDebate`.
 */

import { describe, expect, it } from "vitest"
import {
  caselistVideoHref,
  hasCaselistRoundVideo,
  hasSpeechDoc,
  isFullSpeechDocDebate,
  type CaselistTeamRound,
} from "../src/leaderboard/profile/ProfileCaselistTeam"

const round = (over: Partial<CaselistTeamRound> = {}): CaselistTeamRound => ({
  id: 1,
  side: "A",
  sideLabel: "Aff",
  tournament: "Glenbrooks",
  round: "3",
  roundLabel: "Round 3",
  opponent: "Carrollton CD",
  judge: null,
  report: null,
  video: null,
  file: null,
  ...over,
})

describe("hasSpeechDoc / isFullSpeechDocDebate", () => {
  it("treats a caselist file as a speech doc", () => {
    expect(hasSpeechDoc(null)).toBe(false)
    expect(hasSpeechDoc({ path: "a", name: "a.docx", url: "/a" })).toBe(true)
  })

  it("requires a paired opponent and speech docs on both sides", () => {
    expect(isFullSpeechDocDebate(round())).toBe(false)
    expect(
      isFullSpeechDocDebate(
        round({
          file: { path: "a", name: "own.docx", url: "/own" },
          opponentRound: {
            roundId: 2,
            school: "Carrollton",
            team: "CD",
            debaters: [],
            side: "N",
            sideLabel: "Neg",
            report: null,
            pageUrl: "/@cd",
            file: null,
          },
        }),
      ),
    ).toBe(false)
    expect(
      isFullSpeechDocDebate(
        round({
          file: { path: "a", name: "own.docx", url: "/own" },
          opponentRound: {
            roundId: 2,
            school: "Carrollton",
            team: "CD",
            debaters: [],
            side: "N",
            sideLabel: "Neg",
            report: null,
            pageUrl: "/@cd",
            file: { path: "b", name: "opp.docx", url: "/opp" },
          },
        }),
      ),
    ).toBe(true)
  })
})

describe("caselist round video helpers", () => {
  it("detects a non-empty video field", () => {
    expect(hasCaselistRoundVideo(round())).toBe(false)
    expect(hasCaselistRoundVideo(round({ video: "  " }))).toBe(false)
    expect(hasCaselistRoundVideo(round({ video: "https://youtu.be/abcdefghijk" }))).toBe(true)
  })

  it("builds watch hrefs from URLs and bare YouTube ids", () => {
    expect(caselistVideoHref("https://example.com/v")).toBe("https://example.com/v")
    expect(caselistVideoHref("abcdefghijk")).toBe("https://www.youtube.com/watch?v=abcdefghijk")
    expect(caselistVideoHref("youtu.be/abcdefghijk")).toBe("https://youtu.be/abcdefghijk")
    expect(caselistVideoHref("not a video")).toBeNull()
  })
})
