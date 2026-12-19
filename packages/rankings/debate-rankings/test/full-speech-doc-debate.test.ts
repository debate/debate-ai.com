/**
 * @fileoverview Pins team-page detection of full debates (Read on both sides)
 * and caselist round-video hrefs — mirrors server `isStoredFullDebate`.
 */

import { describe, expect, it } from "vite-plus/test"
import {
  caselistVideoHref,
  hasCaselistRoundVideo,
  hasReadableSpeechDoc,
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

const file = (over: { path?: string; textUrl?: string } = {}) => ({
  path: over.path ?? "a",
  name: "a.docx",
  url: "/a",
  ...(over.textUrl ? { textUrl: over.textUrl, stored: true as const } : {}),
})

const opponentRound = (fileOver?: { path?: string; textUrl?: string } | null) => ({
  roundId: 2,
  school: "Carrollton",
  team: "CD",
  debaters: [] as string[],
  side: "N",
  sideLabel: "Neg",
  report: null,
  pageUrl: "/@cd",
  file: fileOver === null ? null : file(fileOver ?? { path: "b" }),
})

describe("hasSpeechDoc / hasReadableSpeechDoc / isFullSpeechDocDebate", () => {
  it("treats a caselist file as a disclosed speech doc", () => {
    expect(hasSpeechDoc(null)).toBe(false)
    expect(hasSpeechDoc(file())).toBe(true)
    expect(hasSpeechDoc(file({ textUrl: "/text" }))).toBe(true)
  })

  it("requires textUrl for a Read button", () => {
    expect(hasReadableSpeechDoc(null)).toBe(false)
    expect(hasReadableSpeechDoc(file())).toBe(false)
    expect(hasReadableSpeechDoc(file({ textUrl: "  " }))).toBe(false)
    expect(hasReadableSpeechDoc(file({ textUrl: "/text" }))).toBe(true)
  })

  it("requires a paired opponent and Read on both sides, not merely disclosed files", () => {
    expect(isFullSpeechDocDebate(round())).toBe(false)
    expect(
      isFullSpeechDocDebate(
        round({
          file: file({ path: "own" }),
          opponentRound: opponentRound(null),
        }),
      ),
    ).toBe(false)
    // Both sides disclosed files (outline / download only) — no Read buttons.
    expect(
      isFullSpeechDocDebate(
        round({
          file: file({ path: "own" }),
          opponentRound: opponentRound({ path: "opp" }),
        }),
      ),
    ).toBe(false)
    // Only the opponent is readable.
    expect(
      isFullSpeechDocDebate(
        round({
          file: file({ path: "own" }),
          opponentRound: opponentRound({ path: "opp", textUrl: "/text/opp" }),
        }),
      ),
    ).toBe(false)
    expect(
      isFullSpeechDocDebate(
        round({
          file: file({ path: "own", textUrl: "/text/own" }),
          opponentRound: opponentRound({ path: "opp", textUrl: "/text/opp" }),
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
