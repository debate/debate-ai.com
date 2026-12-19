import { describe, expect, it } from "vite-plus/test";
import {
  cardRatingFingerprintMaterial,
  corpusCardRatingKey,
  fingerprintCardRatingKey,
  isCardRatingKey,
  isCardRatingStars,
  parseCorpusCardRatingKey,
} from "../../../src/lib/card-ratings/keys";

describe("corpusCardRatingKey", () => {
  it("round-trips a positive id", () => {
    expect(corpusCardRatingKey(42)).toBe("card:42");
    expect(parseCorpusCardRatingKey("card:42")).toBe(42);
    expect(parseCorpusCardRatingKey("fp:abc")).toBeNull();
  });
});

describe("isCardRatingKey / isCardRatingStars", () => {
  it("accepts corpus and fingerprint keys only", async () => {
    expect(isCardRatingKey("card:1")).toBe(true);
    expect(isCardRatingKey("card:0")).toBe(false);
    expect(isCardRatingKey("nope")).toBe(false);
    const fp = await fingerprintCardRatingKey("Tag\nCite\nBody");
    expect(isCardRatingKey(fp)).toBe(true);
    expect(isCardRatingStars(2)).toBe(true);
    expect(isCardRatingStars(0)).toBe(false);
  });
});

describe("cardRatingFingerprintMaterial", () => {
  it("prefers highlighted text, then underlined, then body", () => {
    expect(
      cardRatingFingerprintMaterial({
        tag: "  Tag  ",
        cite: "Cite",
        body: "full body",
        highlighted: "  lit  bits ",
      }),
    ).toBe("Tag\nCite\nlit bits");
    expect(
      cardRatingFingerprintMaterial({
        tag: "Tag",
        cite: "Cite",
        body: "full body",
        underlined: "under",
      }),
    ).toBe("Tag\nCite\nunder");
  });
});
