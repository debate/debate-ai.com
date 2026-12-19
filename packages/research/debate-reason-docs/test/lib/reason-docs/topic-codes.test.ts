/**
 * @fileoverview Pins the `/<topic code>/<file path>` address of a Topic
 * Starter (and the old `/docs/<topic code>/…` it 308s from): the code scheme
 * read off `debate-topics.json`, the paths that are the editor rather than the
 * help docs, a page or a personal file, and the copy of the code's shape that
 * `@debate-ai/videos` keeps for its sidebar check.
 */

import { describe, it, expect } from "vite-plus/test"
import { isTopicStarterDocsPath } from "@debate-ai/videos"
import {
  PICKER_FORMATS,
  PICKER_MIN_YEAR,
  TOPIC_CATALOG,
  buildTopicCatalog,
  pickerTopicsForFormat,
  findTopicByCode,
  topicOptionLabel,
  topicsForFormat,
  yearsForFormat,
} from "../../../src/lib/reason-docs/topic-codes"
import {
  DEFAULT_TOPIC_CODE,
  isTopicCode,
  normalizeTopicCode,
  parseTopicDocsPath,
  topicDocsHref,
} from "../../../src/lib/reason-docs/topic-doc-paths"

describe("Topic Starters dropdown cutoff", () => {
  it("lists only seasons from 2015 on, with no legacy topics", () => {
    for (const format of ["vcx", "ndt", "ld", "pf"] as const) {
      const items = pickerTopicsForFormat(format)
      expect(items.length).toBeGreaterThan(0)
      expect(items.every((item) => item.year >= PICKER_MIN_YEAR && !item.legacy)).toBe(true)
    }
    expect(pickerTopicsForFormat("vcx").at(-1)?.year).toBe(2015)
  })

  it("keeps an older open topic listed so a direct link still shows it", () => {
    expect(pickerTopicsForFormat("vcx").some((item) => item.code === "vcx1928")).toBe(false)
    expect(pickerTopicsForFormat("vcx", "vcx1928").at(-1)?.code).toBe("vcx1928")
    expect(findTopicByCode("vcx1928")).toBeDefined()
  })
})

describe("topic codes", () => {
  it("codes each format by year, lettering the seasonal ones in order", () => {
    const [policy, ndt, ld1, ld2, pf1] = buildTopicCatalog([
      {
        year: 2027,
        policy_topic_name: "National Health Insurance",
        policy_topic: "Resolved: health.",
        ndt_topic: "Resolved: arms.",
        ld_topics: [
          { start_month: "September", topic_name: "Space", topic: "Resolved: space." },
          { start_month: "November", topic_name: "De-Extinction", topic: "Resolved: de-extinction." },
        ],
        pf_topics: [{ start_month: "September", topic_name: "Data Centers", topic: "Resolved: data." }],
      },
    ])
    expect([policy, ndt, ld1, ld2, pf1].map((item) => item?.code)).toEqual(["vcx27", "ndt27", "lda27", "ldb27", "pfa27"])
    expect(ld2).toMatchObject({ format: "ld", year: 2027, month: "November", name: "De-Extinction" })
  })

  it("gives every resolution in the data a unique, well-formed code", () => {
    const codes = TOPIC_CATALOG.map((item) => item.code)
    expect(new Set(codes).size).toBe(codes.length)
    for (const code of codes) expect(isTopicCode(code)).toBe(true)
    for (const code of codes) expect(normalizeTopicCode(code)).toBe(code)
  })

  it("lists every topic of a format, newest year first", () => {
    const years = yearsForFormat("ld")
    expect(years).toEqual([...years].sort((a, b) => b - a))
    expect(topicsForFormat("ld").every((item) => item.format === "ld")).toBe(true)
  })

  it("lists the pre-2000 policy topics last, as Legacy, from 1927-28", () => {
    const legacy = topicsForFormat("vcx").filter((item) => item.legacy)
    expect(legacy).toHaveLength(72)
    expect(legacy.at(-1)).toMatchObject({ code: "vcx1928", year: 1928, name: "Department of Education" })
    expect(legacy[0]?.code).toBe("vcx1999")
    expect(topicsForFormat("vcx").slice(-legacy.length)).toEqual(legacy)
    expect(topicOptionLabel(legacy.at(-1)!)).toBe("1927-28 · 🏛️ Department of Education")
    expect(findTopicByCode("vcx1928")?.text).toMatch(/^That a federal department of education/)
    expect(parseTopicDocsPath("/docs/vcx1928/aff")).toEqual({ code: "vcx1928", ref: "aff" })
  })

  it("lists the pre-2000 LD topics last, as Legacy, from 1979-80", () => {
    const legacy = topicsForFormat("ld").filter((item) => item.legacy)
    expect(legacy[0]).toMatchObject({ code: "lda1999", year: 1999, month: "September", name: "Sanctity of Life" })
    expect(legacy.at(-1)).toMatchObject({ code: "lda1980", year: 1980, month: "June" })
    expect(topicsForFormat("ld").slice(-legacy.length)).toEqual(legacy)
    expect(topicOptionLabel(legacy[0]!)).toBe("1998-99 · Sep · 🕊️ Sanctity of Life")
    expect(parseTopicDocsPath("/docs/lda1999/aff")).toEqual({ code: "lda1999", ref: "aff" })
  })

  it("codes one Big Questions topic a season", () => {
    expect(findTopicByCode("bq27")).toMatchObject({ format: "bq", year: 2027, name: "Tech Ethics" })
    expect(yearsForFormat("bq")).toContain(2017)
    expect(yearsForFormat("bq")).not.toContain(2018)
  })

  it("leaves Big Questions out of the format dropdown while its codes still resolve", () => {
    expect(PICKER_FORMATS.map((item) => item.id)).toEqual(["vcx", "ndt", "ld", "pf"])
    expect(findTopicByCode("bq27")?.format).toBe("bq")
  })

  it("files each policy topic under its season's ending year", () => {
    expect(findTopicByCode("vcx26")?.text).toMatch(/development of the Arctic\.$/)
    expect(findTopicByCode("vcx25")?.text).toMatch(/intellectual property rights/)
    expect(findTopicByCode("vcx24")?.text).toMatch(/fiscal redistribution/)
  })

  it("files each college (NDT/CEDA) topic under its season's ending year", () => {
    // 2025-26 college policy is collective bargaining, not the HS Arctic topic.
    expect(findTopicByCode("ndt26")?.text).toBe(
      "The United States Federal Government should substantially strengthen collective bargaining rights for workers in the United States.",
    )
    expect(findTopicByCode("ndt25")?.text).toMatch(/clean energy policy for decarbonization/)
    expect(findTopicByCode("ndt24")?.text).toMatch(/restrict its nuclear forces/)
  })

  it("defaults to the newest high-school policy topic", () => {
    // Move DEFAULT_TOPIC_CODE along when debate-topics.json gains a year.
    expect(DEFAULT_TOPIC_CODE).toBe(topicsForFormat("vcx")[0]?.code)
    expect(findTopicByCode(DEFAULT_TOPIC_CODE)?.name).toBeTruthy()
  })
})

describe("parseTopicDocsPath", () => {
  it("reads the code and file path off a topic starter address", () => {
    expect(parseTopicDocsPath("/vcx27/aff/aff-k/k-aff-answers")).toEqual({ code: "vcx27", ref: "aff/aff-k/k-aff-answers" })
    expect(parseTopicDocsPath("/lda27")).toEqual({ code: "lda27", ref: null })
    expect(parseTopicDocsPath("/pfb27/aff/case%20one?share=1#x")).toEqual({ code: "pfb27", ref: "aff/case one" })
    expect(parseTopicDocsPath("/VCX27/Aff")).toEqual({ code: "vcx27", ref: "Aff" })
  })

  it("still reads the old /docs/<code> addresses", () => {
    expect(parseTopicDocsPath("/docs/vcx27/neg/cp/aca-expansion-cp-cndi-2026")).toEqual({
      code: "vcx27",
      ref: "neg/cp/aca-expansion-cp-cndi-2026",
    })
    expect(parseTopicDocsPath("/docs/lda27/")).toEqual({ code: "lda27", ref: null })
  })

  it("leaves the help docs, pages and personal files alone", () => {
    for (const path of [
      "/docs", "/docs/features/drill-sets", "/docs/learn", "/docs/vcx2027/x", "/reason-editor", null,
      "/", "/rank", "/rank/vcx", "/api/docs-tree", "/admin", "/alexgul/aff/case", "/vcx2027/x",
      "/docs/docs/vcx27", "vcx27/aff", "/favicon.ico",
    ]) {
      expect(parseTopicDocsPath(path), String(path)).toBeNull()
    }
  })

  it("reads the old letter-last LD / PF addresses as the new codes", () => {
    expect(parseTopicDocsPath("/docs/pf24a/aff")).toEqual({ code: "pfa24", ref: "aff" })
    expect(parseTopicDocsPath("/docs/ld21b")).toEqual({ code: "ldb21", ref: null })
    expect(parseTopicDocsPath("/ld21b/neg")).toEqual({ code: "ldb21", ref: "neg" })
    expect(normalizeTopicCode("ld21b")).toBe("ldb21")
    expect(normalizeTopicCode("vcx27")).toBe("vcx27")
    expect(findTopicByCode("ld21b")?.code).toBe("ldb21")
  })

  it("round-trips topicDocsHref", () => {
    const href = topicDocsHref("pfb27", "aff/case one")
    expect(href).toBe("/pfb27/aff/case%20one")
    expect(topicDocsHref("vcx27")).toBe("/vcx27")
    expect(parseTopicDocsPath(href)).toEqual({ code: "pfb27", ref: "aff/case one" })
  })

  it("leaves a round video's short address under the same code to the video page", () => {
    for (const path of ["/vcx27/shirley/octofinals/kansas-ss-harvard-ab", "/ldb23/ndt/finals/a-b/1nc/llm", "/pfa27/trevian/r3/x-y"]) {
      expect(parseTopicDocsPath(path), path).toBeNull()
      expect(isTopicStarterDocsPath(path), path).toBe(false)
    }
    // Under a Topic Starter root, or too short to be a round, it is still the editor.
    for (const path of ["/vcx27/aff/aff-k/k-aff-answers", "/ldb23/neg/cp/x", "/pfa27/pro/a/b/c", "/vcx27/shirley/finals", "/vcx27/x"]) {
      expect(parseTopicDocsPath(path), path).not.toBeNull()
      expect(isTopicStarterDocsPath(path), path).toBe(true)
    }
  })

  it("agrees with @debate-ai/videos' copy of the code shape", () => {
    for (const path of ["/vcx27", "/vcx27/aff/aff-k", "/lda1999", "/vcx2027", "/rank", "/alexgul/x", "/docs/vcx27", "/docs/ndt26/x", "/docs/lde27/a/b", "/docs/pfc25", "/docs", "/docs/features", "/docs/vcx2027", "/docs/vcx1928/aff", "/docs/vcx2099", "/docs/lda1999", "/docs/bq27/x", "/docs/bq2027", "/vcx27/shirley/finals/a-b", "/ldb23/ndt/finals/a-b/1nc"]) {
      expect(isTopicStarterDocsPath(path)).toBe(parseTopicDocsPath(path) != null)
    }
  })
})
