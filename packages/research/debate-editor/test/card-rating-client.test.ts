import { describe, expect, it, vi, afterEach } from "vite-plus/test";
import {
  cardRatingFingerprintMaterial,
  fingerprintCardRatingKey,
  formatHoverRatingLabel,
  nextCardRatingStars,
} from "../src/editor/card-rating-client";

describe("nextCardRatingStars", () => {
  it("cycles none → 1 → 2 → 3 → none", () => {
    expect(nextCardRatingStars(null)).toBe(1);
    expect(nextCardRatingStars(1)).toBe(2);
    expect(nextCardRatingStars(2)).toBe(3);
    expect(nextCardRatingStars(3)).toBeNull();
  });
});

describe("fingerprintCardRatingKey", () => {
  it("is stable for the same material", async () => {
    const material = cardRatingFingerprintMaterial({
      tag: "Warming",
      cite: "Smith 24",
      body: "full",
      highlighted: "lit",
    });
    const a = await fingerprintCardRatingKey(material);
    const b = await fingerprintCardRatingKey(material);
    expect(a).toBe(b);
    expect(a).toMatch(/^fp:[a-f0-9]{64}$/);
  });
});

describe("formatHoverRatingLabel", () => {
  it("names the viewer's stars and how many people rated", () => {
    expect(formatHoverRatingLabel({ ratingCount: 0, viewerStars: null })).toContain("No ratings yet");
    expect(formatHoverRatingLabel({ ratingCount: 2, viewerStars: 3 })).toContain("Your rating: 3★");
    expect(formatHoverRatingLabel({ ratingCount: 2, viewerStars: 3 })).toContain("2 people rated");
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});
