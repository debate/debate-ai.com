import { describe, expect, it } from "vite-plus/test"

import {
  canonicalRankingsHref,
  rankingsFormatFromPath,
  rankingsFormatId,
  rankingsHref,
  rankingsPathSlug,
} from "../src/leaderboard/rankingsUrl"

describe("rankingsHref", () => {
  it("puts the format in the path and keeps the rest of the query", () => {
    expect(rankingsHref("VCX", "season=all-time")).toBe("/rank/VCX?season=all-time")
    expect(rankingsHref("ndt", new URLSearchParams("format=VPF&by=schools"))).toBe(
      "/rank/college-policy?by=schools",
    )
    expect(rankingsHref("college-policy")).toBe("/rank/college-policy")
    expect(rankingsHref(null)).toBe("/rank")
  })
})

describe("rankingsFormatId", () => {
  it("maps College Policy aliases onto the NDT division id", () => {
    expect(rankingsFormatId("NDT")).toBe("NDT")
    expect(rankingsFormatId("ndt")).toBe("NDT")
    expect(rankingsFormatId("college-policy")).toBe("NDT")
    expect(rankingsFormatId("COLLEGE-POLICY")).toBe("NDT")
    expect(rankingsFormatId("vcx")).toBe("VCX")
  })
})

describe("rankingsPathSlug", () => {
  it("uses college-policy for NDT and leaves the other slugs upper-cased", () => {
    expect(rankingsPathSlug("NDT")).toBe("college-policy")
    expect(rankingsPathSlug("VCX")).toBe("VCX")
    expect(rankingsPathSlug("COLLEGE-PARLI")).toBe("COLLEGE-PARLI")
  })
})

describe("rankingsFormatFromPath", () => {
  it("reads the format segment, upper-cased", () => {
    expect(rankingsFormatFromPath("/rank/vcx")).toBe("VCX")
    expect(rankingsFormatFromPath("/rank/PARLI/")).toBe("PARLI")
    expect(rankingsFormatFromPath("/rank/college-policy")).toBe("NDT")
    expect(rankingsFormatFromPath("/rank/NDT")).toBe("NDT")
    expect(rankingsFormatFromPath("/rank")).toBeNull()
    expect(rankingsFormatFromPath("/coaching/rankings")).toBeNull()
    expect(rankingsFormatFromPath("/rank/%E0%A4%A")).toBeNull()
    expect(rankingsFormatFromPath(null)).toBeNull()
  })
})

describe("canonicalRankingsHref", () => {
  it("moves old addresses onto /rank/<format>", () => {
    expect(canonicalRankingsHref("/coaching/rankings", "?format=VCX&season=all-time")).toBe(
      "/rank/VCX?season=all-time",
    )
    expect(canonicalRankingsHref("/practice/rankings", "")).toBe("/rank")
    expect(canonicalRankingsHref("/practice/rankings", "?format=NDT&by=schools")).toBe(
      "/rank/college-policy?by=schools",
    )
  })

  it("sends College Policy's former NDT slug to /rank/college-policy", () => {
    expect(canonicalRankingsHref("/rank/NDT", "")).toBe("/rank/college-policy")
    expect(canonicalRankingsHref("/rank/ndt", "?season=2015")).toBe("/rank/college-policy?season=2015")
    expect(canonicalRankingsHref("/rank/COLLEGE-POLICY", "")).toBe("/rank/college-policy")
    expect(canonicalRankingsHref("/rank", "?format=NDT")).toBe("/rank/college-policy")
  })

  it("returns null for an address that is already canonical", () => {
    expect(canonicalRankingsHref("/rank/VCX", "?season=all-time")).toBeNull()
    expect(canonicalRankingsHref("/rank/college-policy", "?season=all-time")).toBeNull()
    expect(canonicalRankingsHref("/rank", "")).toBeNull()
    expect(canonicalRankingsHref("/rankings", "?format=VCX")).toBeNull()
  })
})
