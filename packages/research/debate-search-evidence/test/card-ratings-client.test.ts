import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  corpusCardRatingKey,
  fetchCardRating,
  formatCardRatingCount,
  setCardRating,
} from "../src/lib/card-ratings-client";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("corpusCardRatingKey", () => {
  it("prefixes the numeric corpus id", () => {
    expect(corpusCardRatingKey(7)).toBe("card:7");
  });
});

describe("formatCardRatingCount", () => {
  it("phrases the people count", () => {
    expect(formatCardRatingCount(0)).toBe("No ratings yet");
    expect(formatCardRatingCount(1)).toBe("1 person rated");
    expect(formatCardRatingCount(4)).toBe("4 people rated");
  });
});

describe("fetchCardRating / setCardRating", () => {
  it("GETs one key and PUTs stars", async () => {
    const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (init?.method === "PUT") {
        expect(JSON.parse(String(init.body))).toEqual({ cardKey: "card:1", stars: 2 });
        return new Response(
          JSON.stringify({
            cardKey: "card:1",
            ratingCount: 1,
            starsTotal: 2,
            averageStars: 2,
            viewerStars: 2,
          }),
          { status: 200 },
        );
      }
      expect(url).toContain("key=card%3A1");
      return new Response(
        JSON.stringify({
          cardKey: "card:1",
          ratingCount: 0,
          starsTotal: 0,
          averageStars: null,
          viewerStars: null,
        }),
        { status: 200 },
      );
    });
    expect(await fetchCardRating("card:1", { fetchImpl: fetchImpl as typeof fetch })).toMatchObject({
      ratingCount: 0,
      viewerStars: null,
    });
    expect(await setCardRating("card:1", 2, { fetchImpl: fetchImpl as typeof fetch })).toMatchObject({
      viewerStars: 2,
      ratingCount: 1,
    });
  });
});
