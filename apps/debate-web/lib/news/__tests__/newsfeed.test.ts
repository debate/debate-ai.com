/**
 * @fileoverview Unit tests for Newsfeed builders (format mapping, item shaping,
 * three-month grouping).
 */

import { describe, expect, it, vi } from "vite-plus/test"

/** Avoid loading caselist → tournaments → missing tabroom submodule in unit tests. */
vi.mock("@/lib/caselist/full-debates", () => ({ listFullDebates: vi.fn() }))
vi.mock("@/lib/caselist/opponent-coverage", () => ({ listCoverageCaselists: vi.fn() }))
vi.mock("@/lib/database/schema", () => ({ caselistDocuments: {} }))
vi.mock("drizzle-orm", () => ({ desc: vi.fn(), gte: vi.fn() }))

import {
  NEWSFEED_FORMATS,
  buildNewsfeedDebate,
  buildNewsfeedFile,
  monthsAgoMs,
  newsfeedFormatForSlug,
  toEpochMs,
} from "../newsfeed"
import type { FullDebate } from "@/lib/caselist/full-debates"

describe("newsfeedFormatForSlug", () => {
  it("maps the four openCaselist families onto the Newsfeed formats", () => {
    expect(newsfeedFormatForSlug("ndtceda26")).toBe("college")
    expect(newsfeedFormatForSlug("hspolicy26")).toBe("policy")
    expect(newsfeedFormatForSlug("hspf25")).toBe("pf")
    expect(newsfeedFormatForSlug("hsld26")).toBe("ld")
    expect(newsfeedFormatForSlug("nfald26")).toBe("ld")
  })

  it("rejects unknown slugs", () => {
    expect(newsfeedFormatForSlug("unknown26")).toBeNull()
    expect(newsfeedFormatForSlug("")).toBeNull()
  })
})

describe("buildNewsfeedFile", () => {
  it("builds a file item with school href and epoch ms timestamp", () => {
    const item = buildNewsfeedFile({
      id: 12,
      caselistSlug: "hspolicy26",
      caselistLabel: "HS Policy 2026-27",
      school: "Greenhill",
      team: "AB",
      side: "Aff",
      fileName: "1AC.docx",
      cardCount: 40,
      ingestedAt: 1_700_000_000,
    })
    expect(item).toMatchObject({
      kind: "file",
      id: "file-12",
      format: "policy",
      title: "1AC.docx",
      href: "/@greenhill",
      timestamp: 1_700_000_000_000,
    })
    expect(item?.body).toContain("Greenhill AB")
    expect(item?.body).toContain("40 cards")
  })

  it("skips files with no known format", () => {
    expect(
      buildNewsfeedFile({
        id: 1,
        caselistSlug: "mystery26",
        caselistLabel: "?",
        school: "X",
        team: null,
        side: null,
        fileName: "x.docx",
        cardCount: 0,
        ingestedAt: Date.now(),
      }),
    ).toBeNull()
  })
})

describe("buildNewsfeedDebate", () => {
  const base = (): FullDebate => ({
    id: "10-20",
    caselistSlug: "hspf26",
    caselistLabel: "HS PF 2026-27",
    dataset: "hspf",
    year: 2026,
    tournament: "TOC",
    round: "Quarters",
    createdAt: "2026-11-01T12:00:00.000Z",
    aff: {
      roundId: 10,
      school: "Blake",
      team: "CD",
      side: "A",
      opensource: "a.docx",
      documentId: 1,
      cardCount: 12,
      stored: true,
    },
    neg: {
      roundId: 20,
      school: "Poly",
      team: "EF",
      side: "N",
      opensource: "n.docx",
      documentId: 2,
      cardCount: 9,
      stored: true,
    },
    importableDocumentIds: [1, 2],
    pendingFiles: [],
  })

  it("requires both Aff and Neg speech docs to be stored", () => {
    const missingNeg = base()
    missingNeg.neg.stored = false
    missingNeg.neg.documentId = null
    expect(buildNewsfeedDebate(missingNeg)).toBeNull()
  })

  it("builds a debate item under the PF format", () => {
    const item = buildNewsfeedDebate(base())
    expect(item).toMatchObject({
      kind: "debate",
      format: "pf",
      title: "Blake CD vs Poly EF",
      href: "/@blake",
    })
    expect(item?.body).toContain("TOC")
    expect(item?.timestamp).toBe(Date.parse("2026-11-01T12:00:00.000Z"))
  })
})

describe("helpers", () => {
  it("orders the four formats like the video badges", () => {
    expect(NEWSFEED_FORMATS.map((f) => f.id)).toEqual(["college", "policy", "pf", "ld"])
  })

  it("computes three months back and normalizes timestamps", () => {
    const now = Date.parse("2026-12-06T00:00:00.000Z")
    expect(monthsAgoMs(3, now)).toBe(Date.parse("2026-09-06T00:00:00.000Z"))
    expect(toEpochMs(1_700_000_000)).toBe(1_700_000_000_000)
    expect(toEpochMs(new Date("2026-01-01T00:00:00.000Z"))).toBe(Date.parse("2026-01-01T00:00:00.000Z"))
  })
})
