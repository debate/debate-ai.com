import { describe, expect, it } from "vite-plus/test"
import { debateStyles } from "@debate-ai/timer/src/formats/debate-format-times"
import {
  defaultAffSpeechSlot,
  defaultNegSpeechSlot,
  findSpeechBlockHeadings,
  mapHtmlBlocksToSpeechSlots,
  mergeSideSpeechDocs,
  speechSlotFromBlockTitle,
} from "../src/round/speech-block-slots"

const POLICY = debateStyles.policy.primary.columns

describe("speechSlotFromBlockTitle", () => {
  it("matches a block title that names a speech slot as its own token", () => {
    expect(speechSlotFromBlockTitle("1AC", POLICY)).toBe("1AC")
    expect(speechSlotFromBlockTitle("1AC — Warming", POLICY)).toBe("1AC")
    expect(speechSlotFromBlockTitle("<b>2NR</b> Overview", POLICY)).toBe("2NR")
  })

  it("prefers longer slot names so 1AC wins over AC", () => {
    const slots = ["AC", "1AC", "1AR"]
    expect(speechSlotFromBlockTitle("1AC Case", slots)).toBe("1AC")
  })

  it("ignores ordinary English that only embeds a short alias", () => {
    expect(speechSlotFromBlockTitle("Warming Advantage", POLICY)).toBeNull()
    expect(speechSlotFromBlockTitle("T - Substantial", POLICY)).toBeNull()
  })
})

describe("mapHtmlBlocksToSpeechSlots", () => {
  it("splits HTML on headings that name speech slots", () => {
    const html = [
      "<h1>1AC</h1><p>Aff case</p>",
      "<h2>2AC</h2><p>Answers</p>",
      "<h3>Misc block</h3><p>Non-slot heading stays with the prior speech</p>",
    ].join("")
    const docs = mapHtmlBlocksToSpeechSlots(html, POLICY)
    expect(docs["1AC"]).toContain("Aff case")
    expect(docs["2AC"]).toContain("Answers")
    expect(docs["2AC"]).toContain("Misc block")
    expect(docs["1NC"]).toBeUndefined()
  })

  it("falls back to the whole document under one slot when nothing matched", () => {
    const html = "<p>Whole Aff file with no speech headings</p>"
    expect(mapHtmlBlocksToSpeechSlots(html, POLICY, defaultAffSpeechSlot(POLICY))).toEqual({
      "1AC": html,
    })
    expect(mapHtmlBlocksToSpeechSlots(html, POLICY)).toEqual({})
  })

  it("appends when the same slot heading appears twice", () => {
    const html = "<h1>1NC</h1><p>Off 1</p><h2>1NC</h2><p>Off 2</p>"
    const docs = mapHtmlBlocksToSpeechSlots(html, POLICY)
    expect(docs["1NC"]).toContain("Off 1")
    expect(docs["1NC"]).toContain("Off 2")
  })
})

describe("mergeSideSpeechDocs", () => {
  it("maps Aff and Neg docs into one speechDocs map", () => {
    const aff = "<h1>1AC</h1><p>Case</p><h2>2AC</h2><p>Block</p>"
    const neg = "<h1>1NC</h1><p>Off</p><h2>2NR</h2><p>Overview</p>"
    const docs = mergeSideSpeechDocs(aff, neg, POLICY)
    expect(docs["1AC"]).toContain("Case")
    expect(docs["2AC"]).toContain("Block")
    expect(docs["1NC"]).toContain("Off")
    expect(docs["2NR"]).toContain("Overview")
  })

  it("uses Aff/Neg constructive fallbacks when headings are missing", () => {
    const docs = mergeSideSpeechDocs("<p>aff</p>", "<p>neg</p>", POLICY)
    expect(docs["1AC"]).toBe("<p>aff</p>")
    expect(docs["1NC"]).toBe("<p>neg</p>")
  })
})

describe("defaults and heading finder", () => {
  it("picks constructive defaults per side", () => {
    expect(defaultAffSpeechSlot(POLICY)).toBe("1AC")
    expect(defaultNegSpeechSlot(POLICY)).toBe("1NC")
    expect(defaultAffSpeechSlot(debateStyles.publicForum.primary.columns)).toBe("AC")
    expect(defaultNegSpeechSlot(debateStyles.publicForum.primary.columns)).toBe("NC")
  })

  it("lists matching headings in order", () => {
    const html = "<h1>Intro</h1><h2>1AC Case</h2><p>x</p><h3>1NC</h3>"
    expect(findSpeechBlockHeadings(html, POLICY).map((h) => h.slot)).toEqual(["1AC", "1NC"])
  })
})
