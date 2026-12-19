// @vitest-environment jsdom
/**
 * @fileoverview Edge cases of the speech doc sync helpers: the HTML parser's
 * attribute / entity / tag handling, caption and outline parsing, the AI
 * outline request and the cached outline in localStorage.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import {
  activeOutlineIndex,
  buildSpeechOutlinePrompt,
  captionLineAt,
  docOutline,
  groupDocSections,
  loadSpeechOutline,
  normalizeWord,
  outlinePhrase,
  paceSectionTimings,
  parseSpeechDoc,
  parseSpeechOutline,
  parseWebVtt,
  requestSpeechOutline,
  saveSpeechOutline,
  sectionAtTime,
  shiftTimings,
  speechDocSections,
  speechOutlineKey,
  syncSpeechDoc,
  transcriptSectionTimings,
} from "../src/recorder/speech-doc-sync"
import type { CaptionWord } from "../src/recorder/speech-captions"

const spoken = (text: string, from = 0): CaptionWord[] =>
  text.split(/\s+/).map((word, i) => ({ word, start: from + i, end: from + i + 1 }))

describe("parseSpeechDoc formatting", () => {
  it("reads highlight, underline and bold from tags, classes and inline styles", () => {
    const [p] = parseSpeechDoc(
      [
        "<p>",
        '<span style="background-color: #FFFF00">styled</span> ',
        "<span style='text-decoration: underline'>under</span> ",
        '<span class="pmd-emphasis">emph</span> ',
        '<span class=pmd-highlight>unquoted</span> ',
        '<span class="pmd-highlight" data-highlight="none">off</span> ',
        "<strong>strong</strong> plain",
        "</p>",
      ].join(""),
    )
    const byText = Object.fromEntries(p.runs.map((r) => [r.text.trim(), r]))
    expect(byText.styled.highlight).toBe(true)
    expect(byText.under.underline).toBe(true)
    expect(byText.emph.underline).toBe(true)
    expect(byText.unquoted.highlight).toBe(true)
    expect(byText.off.highlight).toBe(false)
    expect(byText.strong.bold).toBe(true)
    expect(byText.plain).toMatchObject({ highlight: false, underline: false, bold: false })
  })

  it("decodes entities, drops comments, and splits at line breaks but ignores other void, self-closing and stray closing tags", () => {
    const paragraphs = parseSpeechDoc(
      "<p>Tom &amp; Jerry &lt;3 &quot;cheese&quot; it&#39;s &#65;&nbsp;B<!-- hidden --><br>next<img src=x><hr/></span></p><p>second</p>",
    )
    expect(paragraphs.map((p) => p.text)).toEqual(['Tom & Jerry <3 "cheese" it\'s A B', "next", "second"])
  })

  it("ignores whitespace-only text between blocks and splits paragraphs at block tags", () => {
    const paragraphs = parseSpeechDoc("<div>one</div>   <div>two <b>bold</b></div>\n<ul><li>three</li></ul>")
    expect(paragraphs.map((p) => p.text)).toEqual(["one", "two bold", "three"])
  })

  it("closes only the matching open tag, so formatting ends where its tag does", () => {
    const [p] = parseSpeechDoc("<p><b>bold <i>both</b> still</i> end</p>")
    const flags = p.runs.map((r) => [r.text.trim(), r.bold])
    expect(flags[0]).toEqual(["bold", true])
    expect(flags.at(-1)).toEqual(["end", false])
  })

  it("trims the paragraph's leading and trailing whitespace from its runs", () => {
    const [p] = parseSpeechDoc("<p>  <b>  lead</b> tail  </p>")
    expect(p.text).toBe("lead tail")
    expect(p.runs[0].text).toBe("lead")
    expect(p.runs.at(-1)!.text).toBe(" tail")
  })

  it("treats analytics and nested headings by their tag and class levels", () => {
    const paragraphs = parseSpeechDoc(
      '<h1>Pocket</h1><div class="pmd-block">Block</div><h3>H3</h3><p class="pmd-analytic">Analytic</p><p>Body</p>',
    )
    expect(paragraphs.map((p) => [p.text, p.level, p.analytic])).toEqual([
      ["Pocket", 1, false],
      ["Block", 3, false],
      ["H3", 3, false],
      ["Analytic", null, true],
      ["Body", null, false],
    ])
  })
})

describe("normalizeWord", () => {
  it("drops stopwords and short words, strips punctuation, and stems plurals", () => {
    expect(normalizeWord("The")).toBe("")
    expect(normalizeWord("is")).toBe("")
    expect(normalizeWord("Tariffs,")).toBe("tariff")
    expect(normalizeWord("class")).toBe("class")
    expect(normalizeWord("gas")).toBe("gas")
    expect(normalizeWord("Économie")).toBe("économie")
  })
})

describe("groupDocSections", () => {
  it("makes the text before the first heading a section of its own", () => {
    const sections = groupDocSections(parseSpeechDoc('<p>Intro words here</p><h4 class="pmd-tag">Tag one</h4><p>Body</p>'))
    expect(sections.map((s) => [s.title, s.level])).toEqual([["Intro words here", null], ["Tag one", 4]])
  })

  it("reads everything in an unmarked card but only highlighted or bold text in a marked one", () => {
    const [unmarked] = speechDocSections('<h4 class="pmd-tag">Tag</h4><p>alpha beta gamma</p>')
    expect(unmarked.readWordCount).toBe(4)
    const [marked] = speechDocSections('<h4 class="pmd-tag">Tag</h4><p>alpha <mark>beta</mark> gamma</p>')
    expect(marked.readWordCount).toBe(2)
    expect(marked.tokens).toEqual(["tag", "beta"].filter((t) => t.length >= 3))
  })
})

describe("paceSectionTimings and sectionAtTime", () => {
  const sections = speechDocSections('<h4 class="pmd-tag">Short</h4><h4 class="pmd-tag">Longer tag with more words to read</h4>')

  it("gives each section a share of the speech by its reading load, and none for no sections", () => {
    expect(paceSectionTimings([], 60)).toEqual([])
    const timings = paceSectionTimings(sections, 70)
    expect(timings[0]).toEqual({ section: 0, start: 0 })
    expect(timings[1].start).toBeCloseTo((70 * 1) / 8, 5)
  })

  it("clamps a negative duration to zero", () => {
    expect(paceSectionTimings(sections, -5).every((t) => t.start === 0)).toBe(true)
  })

  it("finds the section at a time, falling back to the first before any started", () => {
    const timings = [{ section: 2, start: 5 }, { section: 3, start: 10 }]
    expect(sectionAtTime([], 3)).toBeNull()
    expect(sectionAtTime(timings, 0)).toBe(2)
    expect(sectionAtTime(timings, 10)).toBe(3)
    expect(sectionAtTime(timings, 99)).toBe(3)
  })

  it("shifts timings by an offset without mutating them", () => {
    const timings = [{ section: 0, start: 1 }]
    expect(shiftTimings(timings, 30)).toEqual([{ section: 0, start: 31 }])
    expect(timings[0].start).toBe(1)
  })
})

describe("transcriptSectionTimings", () => {
  const sections = speechDocSections(
    '<h4 class="pmd-tag">Manufacturing exports collapse</h4><p>steel tariffs raised factory costs</p>' +
      '<h4 class="pmd-tag">Nuclear war escalation</h4><p>militarized conflict rival powers</p>',
  )

  it("has no estimate without sections or with too few content words", () => {
    expect(transcriptSectionTimings([], spoken("steel tariffs raised factory"))).toBeNull()
    expect(transcriptSectionTimings(sections, spoken("steel the"))).toBeNull()
    expect(transcriptSectionTimings(sections, [])).toBeNull()
  })

  it("distrusts a transcript that matches almost nothing, and falls back to pace", () => {
    const words = spoken("banana orange mango papaya kiwi lemon melon peach grape berry")
    expect(transcriptSectionTimings(sections, words)).toBeNull()
    const sync = syncSpeechDoc(sections, words, 40)
    expect(sync.method).toBe("pace")
    expect(sync.timings).toHaveLength(2)
  })

  it("follows a transcript that moves through both cards, starting the first at zero", () => {
    const words = spoken(
      "manufacturing exports collapse steel tariffs raised factory costs nuclear war escalation militarized conflict rival powers",
    )
    const sync = syncSpeechDoc(sections, words, 14)
    expect(sync.method).toBe("transcript")
    expect(sync.timings[0]).toEqual({ section: 0, start: 0 })
    expect(sync.timings.at(-1)!.section).toBe(1)
    expect(sync.timings.at(-1)!.start).toBeGreaterThan(5)
  })

  it("handles a transcript that stays in one card", () => {
    const words = spoken("manufacturing exports collapse steel tariffs raised factory costs")
    expect(transcriptSectionTimings(sections, words)).toEqual([{ section: 0, start: 0 }])
  })
})

describe("parseWebVtt", () => {
  it("reads hours, comma milliseconds, cue settings and multi-line cues, sorted by start", () => {
    const cues = parseWebVtt(
      "WEBVTT\r\n\r\n2\r\n00:01:02,5 --> 01:00:03.250 align:start\r\nsecond\r\nline\r\n\r\n00:00:01.000 --> 00:00:02.000\r\nfirst\r\n",
    )
    expect(cues).toEqual([
      { start: 1, end: 2, text: "first" },
      { start: 62.5, end: 3603.25, text: "second line" },
    ])
  })

  it("skips blocks with no timing, a bad time, or no text", () => {
    expect(parseWebVtt(null)).toEqual([])
    expect(parseWebVtt("")).toEqual([])
    expect(
      parseWebVtt("WEBVTT\n\nNOTE comment\n\nxx:yy --> 00:00:02.000\ntext\n\n00:00:01.000 --> 00:00:02.000\n\n00:00:01.000 --> nope\ntext"),
    ).toEqual([])
  })
})

describe("captionLineAt", () => {
  const words: CaptionWord[] = spoken("one two three four five six")
  const lines = [{ wordIndex: 0 }, { wordIndex: 2 }, { wordIndex: 4 }]

  it("has no line without lines or before the first word", () => {
    expect(captionLineAt([], words, 1)).toBeNull()
    expect(captionLineAt(lines, words, -1)).toBeNull()
  })

  it("returns the line around the active word, through to the last word for the final line", () => {
    expect(captionLineAt(lines, words, 3)).toEqual({ line: 1, words: words.slice(2, 4), active: 1 })
    expect(captionLineAt(lines, words, 5)).toEqual({ line: 2, words: words.slice(4), active: 1 })
    expect(captionLineAt(lines, words, 0)?.line).toBe(0)
  })
})

describe("outline", () => {
  it("shortens long phrases at a word boundary and trims trailing punctuation", () => {
    expect(outlinePhrase("  short   phrase ")).toBe("short phrase")
    expect(outlinePhrase("a b c d, e", 4)).toBe("a b c d…")
    expect(outlinePhrase("one two three four.", 3)).toBe("one two three…")
    expect(outlinePhrase("")).toBe("")
  })

  it("ranks tag-only docs as H1, one heading level plus tags as H1/H2, and three levels as H1/H2/H3", () => {
    const tagsOnly = speechDocSections('<h4 class="pmd-tag">Tag a</h4><h4 class="pmd-tag">Tag b</h4>')
    expect(docOutline(tagsOnly, [{ section: 0, start: 0 }, { section: 1, start: 4 }]).map((i) => i.level)).toEqual([1, 1])

    const oneLevel = speechDocSections('<h2 class="pmd-hat">Hat</h2><h4 class="pmd-tag">Tag</h4>')
    expect(docOutline(oneLevel, [{ section: 0, start: 0 }, { section: 1, start: 4 }]).map((i) => i.level)).toEqual([1, 2])

    const three = speechDocSections(
      '<h1 class="pmd-pocket">Pocket</h1><h2 class="pmd-hat">Hat</h2><h3 class="pmd-block">Block</h3><h4 class="pmd-tag">Tag</h4>',
    )
    const items = docOutline(three, three.map((s) => ({ section: s.index, start: s.index })))
    expect(items.map((i) => i.level)).toEqual([1, 2, 2, 3])
  })

  it("skips timings for sections that don't exist or have no heading level", () => {
    const sections = speechDocSections('<p>Intro</p><h4 class="pmd-tag">Tag</h4>')
    const items = docOutline(sections, [{ section: 0, start: 0 }, { section: 9, start: 1 }, { section: 1, start: 2 }])
    expect(items).toEqual([{ level: 1, text: "Tag", start: 2 }])
  })

  it("finds the outline item being said at a time", () => {
    const items = [
      { level: 1 as const, text: "a", start: 2 },
      { level: 2 as const, text: "b", start: 6 },
    ]
    expect(activeOutlineIndex(items, 0)).toBe(-1)
    expect(activeOutlineIndex(items, 2)).toBe(0)
    expect(activeOutlineIndex(items, 100)).toBe(1)
    expect(activeOutlineIndex([], 5)).toBe(-1)
  })
})

describe("AI outline", () => {
  const lines = [{ start: 0, text: "Contention one" }, { start: 8, text: "Link" }, { start: 15, text: "claim" }]

  it("builds a numbered prompt", () => {
    expect(buildSpeechOutlinePrompt("1AC", lines)).toBe("Speech: 1AC\n\nTranscript:\n[0] Contention one\n[1] Link\n[2] claim")
  })

  it("parses a reply wrapped in prose, mapping lines to times and ordering by line", () => {
    const reply = `Sure: [{"level":3,"text":"claim","line":2},{"level":1,"text":" Contention one ","line":0}] done`
    expect(parseSpeechOutline(reply, lines)).toEqual([
      { level: 1, text: "Contention one", start: 0 },
      { level: 3, text: "claim", start: 15 },
    ])
  })

  it("drops entries with blank text, a bad line number or an unknown level", () => {
    const reply = JSON.stringify([
      { level: 1, text: "", line: 0 },
      { level: 1, text: "x", line: 7 },
      { level: 1, text: "x", line: -1 },
      { level: 1, text: "x", line: 1.5 },
      { level: 4, text: "x", line: 1 },
      null,
      { level: 2, text: 5, line: 1 },
      { level: 2, text: "keeper", line: 1 },
    ])
    expect(parseSpeechOutline(reply, lines)).toEqual([{ level: 2, text: "keeper", start: 8 }])
  })

  it("is null for unusable replies", () => {
    expect(parseSpeechOutline("no array here", lines)).toBeNull()
    expect(parseSpeechOutline("[not json]", lines)).toBeNull()
    expect(parseSpeechOutline("[]", lines)).toBeNull()
    expect(parseSpeechOutline('[{"level":1,"text":"x","line":0}]', [])).toBeNull()
    expect(parseSpeechOutline("] reversed [", lines)).toBeNull()
  })

  describe("requestSpeechOutline", () => {
    afterEach(() => {
      vi.unstubAllGlobals()
    })
    const reply = (body: unknown, ok = true, status = 200) =>
      ({
        ok,
        status,
        json: async () => {
          if (body instanceof Error) throw body
          return body
        },
      }) as unknown as Response

    it("posts the transcript and returns the parsed outline", async () => {
      const fetchMock = vi.fn().mockResolvedValue(reply({ text: '[{"level":1,"text":"Contention one","line":0}]' }))
      vi.stubGlobal("fetch", fetchMock)
      expect(await requestSpeechOutline("1AC", lines, "/api/ai")).toEqual([{ level: 1, text: "Contention one", start: 0 }])
      const [url, init] = fetchMock.mock.calls[0]
      expect(url).toBe("/api/ai")
      const body = JSON.parse(init.body)
      expect(body.messages[0].content).toContain("[0] Contention one")
      expect(body.maxTokens).toBe(2048)
    })

    it("refuses an empty transcript without a request", async () => {
      const fetchMock = vi.fn()
      vi.stubGlobal("fetch", fetchMock)
      await expect(requestSpeechOutline("1AC", [])).rejects.toThrow("no transcript")
      expect(fetchMock).not.toHaveBeenCalled()
    })

    it("surfaces the proxy's message, or the status when it gives none", async () => {
      vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(reply({ error: "Rate limited" }, false, 429)))
      await expect(requestSpeechOutline("1AC", lines)).rejects.toThrow("Rate limited")
      vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(reply(new SyntaxError("html"), false, 502)))
      await expect(requestSpeechOutline("1AC", lines)).rejects.toThrow("AI outline request failed (502).")
      vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(reply(null, false, 500)))
      await expect(requestSpeechOutline("1AC", lines)).rejects.toThrow("AI outline request failed (500).")
    })

    it("rejects a reply that isn't an outline", async () => {
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue(reply({ text: "I cannot do that" })))
      await expect(requestSpeechOutline("1AC", lines)).rejects.toThrow("couldn't be read as an outline")
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue(reply({})))
      await expect(requestSpeechOutline("1AC", lines)).rejects.toThrow("couldn't be read as an outline")
    })
  })
})

describe("cached outline", () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => vi.restoreAllMocks())
  const items = [{ level: 1 as const, text: "a", start: 1 }]

  it("round-trips for the same transcript version and misses for another", () => {
    saveSpeechOutline("r1", "1AC", "v1", items)
    expect(localStorage.getItem(speechOutlineKey("r1", "1AC"))).toContain('"version":"v1"')
    expect(loadSpeechOutline("r1", "1AC", "v1")).toEqual(items)
    expect(loadSpeechOutline("r1", "1AC", "v2")).toBeNull()
    expect(loadSpeechOutline("r1", "2AC", "v1")).toBeNull()
  })

  it("is null for corrupt or malformed cache entries", () => {
    localStorage.setItem(speechOutlineKey("r1", "1AC"), "{corrupt")
    expect(loadSpeechOutline("r1", "1AC", "v1")).toBeNull()
    localStorage.setItem(speechOutlineKey("r1", "1AC"), JSON.stringify({ version: "v1", items: "nope" }))
    expect(loadSpeechOutline("r1", "1AC", "v1")).toBeNull()
  })

  it("doesn't throw when storage is blocked", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota")
    })
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked")
    })
    expect(() => saveSpeechOutline("r1", "1AC", "v1", items)).not.toThrow()
    expect(loadSpeechOutline("r1", "1AC", "v1")).toBeNull()
  })
})
