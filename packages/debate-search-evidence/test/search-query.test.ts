import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_SEARCH_FILTERS,
  EMPTY_FILTERS,
  SEARCH_DEBOUNCE_MS,
  buildSearchParams,
  buildSearchUrl,
  buildCardsSearchHref,
  buildAutocompleteUrl,
  fetchSearchSuggestions,
  inlineCompletionSuffix,
  readCardsSearchParams,
} from "../src/lib/search-query";

const base = {
  searchTerm: "",
  sortBy: "_text_match:desc",
  filters: EMPTY_FILTERS,
};

describe("buildSearchParams", () => {
  it("always sends the sort order", () => {
    expect(buildSearchParams(base).get("sort")).toBe("_text_match:desc");
  });

  it("omits a blank or whitespace-only query", () => {
    expect(buildSearchParams(base).has("q")).toBe(false);
    expect(buildSearchParams({ ...base, searchTerm: "   " }).has("q")).toBe(
      false,
    );
  });

  it("trims the query before sending it", () => {
    expect(buildSearchParams({ ...base, searchTerm: "  warming " }).get("q")).toBe(
      "warming",
    );
  });

  it("passes through non-empty text filters only", () => {
    const params = buildSearchParams({
      ...base,
      filters: { ...EMPTY_FILTERS, year: "2024", school: "Michigan" },
    });

    expect(params.get("year")).toBe("2024");
    expect(params.get("school")).toBe("Michigan");
    expect(params.has("team")).toBe(false);
    expect(params.has("tournament")).toBe(false);
    expect(params.has("author")).toBe(false);
  });

  it("sends the author filter as a plain parameter", () => {
    const params = buildSearchParams({
      ...base,
      filters: { ...EMPTY_FILTERS, author: "Chilton" },
    });

    expect(params.get("author")).toBe("Chilton");
  });

  it("treats the 'all' event sentinel as no event filter", () => {
    const all = buildSearchParams({
      ...base,
      filters: { ...EMPTY_FILTERS, event: "all" },
    });
    const ld = buildSearchParams({
      ...base,
      filters: { ...EMPTY_FILTERS, event: "LD" },
    });

    expect(all.has("event")).toBe(false);
    expect(ld.get("event")).toBe("LD");
  });

  it("serializes enabled boolean filters as 1 and drops disabled ones", () => {
    const params = buildSearchParams({
      ...base,
      filters: {
        ...EMPTY_FILTERS,
        searchHighlighted: true,
        searchQuotes: true,
      },
    });

    expect(params.get("searchHighlighted")).toBe("1");
    expect(params.get("searchQuotes")).toBe("1");
    expect(params.has("searchUnderlined")).toBe(false);
    expect(params.has("searchAllText")).toBe(false);
  });

  it("sends the block-titles scope the search sidebar offers", () => {
    // The sidebar's "Blocks" option used to set a key the filter state did not
    // have, so choosing it sent nothing and scoped nothing.
    const params = buildSearchParams({
      ...base,
      filters: { ...EMPTY_FILTERS, searchBlockAndFileTitles: true },
    });

    expect(params.get("searchBlockAndFileTitles")).toBe("1");
  });

  it("sends nothing but the sort order for the empty filter state", () => {
    expect([...buildSearchParams(base).keys()]).toEqual(["sort"]);
  });
});

describe("buildSearchUrl", () => {
  it("prefixes the serialized params with the cards API path", () => {
    expect(buildSearchUrl({ ...base, searchTerm: "nuclear war" })).toBe(
      "/api/search?sort=_text_match%3Adesc&q=nuclear+war",
    );
  });
});

describe("search constants", () => {
  it("debounces searches by 300ms", () => {
    expect(SEARCH_DEBOUNCE_MS).toBe(300);
  });

  it("starts with every filter cleared", () => {
    expect(Object.values(EMPTY_FILTERS).every((v) => v === "" || v === false)).toBe(
      true,
    );
  });
});

describe("buildCardsSearchHref", () => {
  it("links to the bare search page when nothing is pre-filled", () => {
    expect(buildCardsSearchHref({})).toBe("/research/cards");
    expect(buildCardsSearchHref({ q: "  ", event: "all" })).toBe("/research/cards");
  });

  it("carries the term, year and format", () => {
    expect(buildCardsSearchHref({ q: "Arctic", year: 2024, event: "CX" })).toBe(
      "/research/cards?q=Arctic&year=2024&event=CX",
    );
  });

  it("carries source outlet and source-type filters", () => {
    expect(buildCardsSearchHref({ source: "nytimes" })).toBe("/research/cards?source=nytimes");
    expect(buildCardsSearchHref({ sourceType: "journals" })).toBe(
      "/research/cards?sourceType=journals",
    );
    const params = buildSearchParams({
      ...base,
      filters: { ...EMPTY_FILTERS, source: "slate", sourceType: "news" },
    });
    expect(params.get("source")).toBe("slate");
    expect(params.get("sourceType")).toBe("news");
  });

  it("round-trips through readCardsSearchParams", () => {
    const href = buildCardsSearchHref({ q: "Water", year: "2023", event: "NDT" });
    const { searchTerm, filters } = readCardsSearchParams(new URL(href, "https://x").searchParams);
    expect(searchTerm).toBe("Water");
    expect(filters).toEqual({ ...EMPTY_FILTERS, year: "2023", event: "NDT" });
  });

  it("round-trips source filters through readCardsSearchParams", () => {
    const href = buildCardsSearchHref({ source: "nytimes", sourceType: "news" });
    const { filters } = readCardsSearchParams(new URL(href, "https://x").searchParams);
    expect(filters).toEqual({ ...EMPTY_FILTERS, source: "nytimes", sourceType: "news" });
  });

  it("opens Team Outlines on the Outlines kind flag", () => {
    expect(buildCardsSearchHref({ searchOutlines: true })).toBe(
      "/research/cards?searchOutlines=1",
    );
    const { filters } = readCardsSearchParams(
      new URL("/research/cards?searchOutlines=1", "https://x").searchParams,
    );
    expect(filters).toEqual({ ...EMPTY_FILTERS, searchOutlines: true });
  });
});

describe("DEFAULT_SEARCH_FILTERS", () => {
  it("opens on the Quotes toggle and nothing else", () => {
    expect(DEFAULT_SEARCH_FILTERS).toEqual({ ...EMPTY_FILTERS, searchQuotes: true });
    expect(buildSearchParams({ searchTerm: "", sortBy: "_text_match:desc", filters: DEFAULT_SEARCH_FILTERS }).get("searchQuotes")).toBe("1");
  });
});

describe("search box autocomplete", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("asks the server to complete the whole query", () => {
    expect(buildAutocompleteUrl("nuclear det", 5)).toBe("/api/search/autocomplete?q=nuclear+det&limit=5");
  });

  it("returns completions, and nothing for a too-short or finished word", async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({ suggestions: [{ completion: "nuclear deterrence" }, { completion: "nuclear det" }] }),
    );
    vi.stubGlobal("fetch", fetchMock);
    expect(await fetchSearchSuggestions("nuclear det")).toEqual(["nuclear deterrence"]);
    expect(await fetchSearchSuggestions("nuclear d")).toEqual([]);
    expect(await fetchSearchSuggestions("nuclear ")).toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("degrades to no suggestions when the request fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 500 })));
    expect(await fetchSearchSuggestions("nuclear")).toEqual([]);
  });
});

describe("inlineCompletionSuffix", () => {
  it("returns the rest of a suggestion that continues the query", () => {
    expect(inlineCompletionSuffix("nuclear deter", "nuclear deterrence")).toBe("rence");
  });

  it("ignores case in the typed part", () => {
    expect(inlineCompletionSuffix("Nuclear Deter", "nuclear deterrence")).toBe("rence");
  });

  it("is empty when the suggestion doesn't continue the query or adds nothing", () => {
    expect(inlineCompletionSuffix("nuclear", "deterrence")).toBe("");
    expect(inlineCompletionSuffix("nuclear", "nuclear")).toBe("");
    expect(inlineCompletionSuffix("", "nuclear")).toBe("");
    expect(inlineCompletionSuffix("nuclear", undefined)).toBe("");
  });
});
