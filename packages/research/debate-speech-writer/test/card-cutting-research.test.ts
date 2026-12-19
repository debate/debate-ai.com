/**
 * @fileoverview Card-cutting qwksearch research: search → open → full text,
 * assignment start loads the standard before research.
 */
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

const agentSearch = vi.fn();
const getArticle = vi.fn();
vi.mock("qwksearch-api-client", () => ({
  agentSearch: (...args: unknown[]) => agentSearch(...args),
  getArticle: (...args: unknown[]) => getArticle(...args),
}));

import {
  CARD_CUTTING_QWKSEARCH_API_BASE,
  buildCardCuttingDraftUserPrompt,
  extractCardCuttingFullText,
  researchCardCuttingSources,
  searchCardCuttingCandidates,
  startCardCuttingAssignment,
} from "../src/index";
import { debateCardCuttingStandardPrompt } from "../src/prompts/debate-card-cutting-standard";

const BODY =
  "<p>Colonization faces unresolved life-support barriers because closed-loop systems fail at scale under current engineering limits.</p>";

beforeEach(() => {
  agentSearch.mockReset();
  getArticle.mockReset();
});

describe("searchCardCuttingCandidates", () => {
  it("searches qwksearch with an explicit base URL and dedupes URLs", async () => {
    agentSearch.mockResolvedValue({
      data: {
        results: [
          { title: "A", url: "https://ex.test/a", content: "snip a", engine: "scholar" },
          { title: "A again", url: "https://ex.test/a", content: "dup" },
          { title: "B", url: "https://ex.test/b", content: "snip b" },
        ],
      },
    });

    const hits = await searchCardCuttingCandidates(["mars colonization barriers"], {
      searchFn: agentSearch,
      maxResultsPerQuery: 10,
    });

    expect(agentSearch).toHaveBeenCalledWith(
      expect.objectContaining({
        baseUrl: CARD_CUTTING_QWKSEARCH_API_BASE,
        query: expect.objectContaining({ q: "mars colonization barriers", cat: "science" }),
      }),
    );
    expect(hits).toHaveLength(2);
    expect(hits[0]).toMatchObject({ url: "https://ex.test/a", snippet: "snip a" });
  });

  it("throws when search returns an API error", async () => {
    agentSearch.mockResolvedValue({ error: "rate limited" });
    await expect(searchCardCuttingCandidates(["x"], { searchFn: agentSearch })).rejects.toThrow(
      "rate limited",
    );
  });
});

describe("extractCardCuttingFullText", () => {
  it("extracts full article text via getArticle", async () => {
    getArticle.mockResolvedValue({
      data: {
        article: {
          html: BODY,
          title: "Life support",
          url: "https://ex.test/a",
          author: "Smith",
          date: "2024",
          word_count: 42,
        },
      },
    });

    const source = await extractCardCuttingFullText("https://ex.test/a", { getArticleFn: getArticle });
    expect(getArticle).toHaveBeenCalledWith({
      baseUrl: CARD_CUTTING_QWKSEARCH_API_BASE,
      query: { url: "https://ex.test/a" },
      signal: undefined,
    });
    expect(source.text).toMatch(/closed-loop systems/);
    expect(source.author).toBe("Smith");
    expect(source.wordCount).toBe(42);
  });

  it("rejects snippet-thin / empty extractions", async () => {
    getArticle.mockResolvedValue({ data: { article: { html: "<p>x</p>" } } });
    await expect(
      extractCardCuttingFullText("https://ex.test/thin", { getArticleFn: getArticle }),
    ).rejects.toThrow(/No readable article text/);
  });
});

describe("researchCardCuttingSources", () => {
  it("opens hits and keeps only successful full-text extractions", async () => {
    agentSearch.mockResolvedValue({
      data: {
        results: [
          { title: "Good", url: "https://ex.test/good", content: "lead" },
          { title: "Bad", url: "https://ex.test/bad", content: "lead" },
        ],
      },
    });
    getArticle
      .mockResolvedValueOnce({
        data: { article: { html: BODY, title: "Good", url: "https://ex.test/good" } },
      })
      .mockResolvedValueOnce({ data: { article: { html: "<p>no</p>" } } });

    const result = await researchCardCuttingSources(["query"], {
      searchFn: agentSearch,
      getArticleFn: getArticle,
      maxFullTextExtracted: 5,
    });

    expect(result.fullTextSources).toHaveLength(1);
    expect(result.fullTextSources[0]?.searchSnippet).toBe("lead");
    expect(result.failedUrls).toEqual([
      expect.objectContaining({ url: "https://ex.test/bad" }),
    ]);
  });
});

describe("startCardCuttingAssignment", () => {
  it("loads the standard at the start, maps the brief, then researches", async () => {
    agentSearch.mockResolvedValue({
      data: { results: [{ title: "S", url: "https://ex.test/s", content: "snip" }] },
    });
    getArticle.mockResolvedValue({
      data: { article: { html: BODY, title: "S", url: "https://ex.test/s" } },
    });

    const result = await startCardCuttingAssignment({
      argument: "Space Colonization",
      direction: "No Solvency",
      masterFilePath: "files/Master file.docx",
      researchQueries: ["mars life support barriers"],
      research: { searchFn: agentSearch, getArticleFn: getArticle },
    });

    expect(result.standard).toBe(debateCardCuttingStandardPrompt);
    expect(result.completedSteps).toEqual(["map", "research"]);
    expect(result.currentStep).toBe("research");
    expect(result.brief.masterFilePath).toBe("files/Master file.docx");
    expect(result.fullTextSources[0]?.text).toMatch(/life-support/);
    expect(result.searchHits[0]?.snippet).toBe("snip");
  });

  it("stops after map when no research queries are given", async () => {
    const result = await startCardCuttingAssignment({ argument: "Inequality DA" });
    expect(result.completedSteps).toEqual(["map"]);
    expect(result.currentStep).toBe("map");
    expect(agentSearch).not.toHaveBeenCalled();
    expect(result.fullTextSources).toEqual([]);
  });
});

describe("buildCardCuttingDraftUserPrompt", () => {
  it("includes full text and refuses snippet-only evidence framing", () => {
    const brief = {
      argument: "Space",
      direction: "No Solvency",
      documentsToRead: [],
      scopeLimits: "none stated",
      targetAtSection: "AT: Space",
      deliverable: "cards",
      masterFilePath: "Master file.docx",
      text: "Card-cutting task brief:\n- Argument: Space",
    };
    const prompt = buildCardCuttingDraftUserPrompt({
      brief,
      opposingArgument: "Aff says colonization solves extinction.",
      fullTextSources: [
        {
          url: "https://ex.test/a",
          title: "Life support",
          html: BODY,
          text: "Colonization faces unresolved life-support barriers because closed-loop systems fail.",
          searchSnippet: "should not be the only evidence",
        },
      ],
    });
    expect(prompt).toContain("FULL-TEXT SOURCES");
    expect(prompt).toContain("closed-loop systems fail");
    expect(prompt).toContain("snippets are not evidence");
    expect(prompt).toContain("Aff says colonization solves extinction.");
  });
});
