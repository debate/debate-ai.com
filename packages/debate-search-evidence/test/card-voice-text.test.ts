/**
 * @fileoverview Unit tests for Shared Cites Read aloud text extraction.
 */

import { describe, expect, it } from "vitest";
import { parseHTML } from "linkedom";
import { cardVoiceTexts, underlinedCardText } from "../src/lib/card-voice-text";

function doc() {
  return parseHTML("<!DOCTYPE html><html><body></body></html>").document;
}

describe("cardVoiceTexts", () => {
  it("speaks the cite tag then underlined / highlighted runs", () => {
    const texts = cardVoiceTexts(
      "Smith 24",
      "<p>Intro <u>underlined claim</u> and <mark>highlighted impact</mark>.</p>",
      doc(),
    );
    expect(texts[0]).toBe("Smith 24.");
    expect(texts[1]).toContain("underlined claim");
    expect(texts[1]).toContain("highlighted impact");
  });

  it("falls back to body text when nothing is marked", () => {
    const texts = cardVoiceTexts(undefined, "<p>Plain warrant text here.</p>", doc());
    expect(texts).toEqual(["Plain warrant text here."]);
  });
});

describe("underlinedCardText", () => {
  it("skips stats and elided recovery text", () => {
    const document = doc();
    const root = document.createElement("div");
    root.innerHTML =
      '<p class="stats">📊 12 words</p><p><u>read this</u></p><p class="debate-elided">skip me</p>';
    expect(underlinedCardText(root)).toBe("read this");
  });
});
