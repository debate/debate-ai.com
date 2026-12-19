/**
 * @fileoverview Unit tests for Shared Cites Read aloud text extraction.
 */

import { describe, expect, it } from "vite-plus/test";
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

  it("returns an empty list when there is nothing to speak", () => {
    expect(cardVoiceTexts(undefined, undefined, doc())).toEqual([]);
    expect(cardVoiceTexts("   ", "", doc())).toEqual([]);
  });

  it("does not double-speak a mark nested inside a underline", () => {
    const texts = cardVoiceTexts(
      "Lee 25",
      "<p><u>outer <mark>inner</mark> tail</u></p>",
      doc(),
    );
    expect(texts[0]).toBe("Lee 25.");
    expect(texts[1]).toBe("outer inner tail");
  });

  it("skips an italic-only cite line in the body fallback", () => {
    const texts = cardVoiceTexts(
      undefined,
      '<div class="debate-card"><p><em>Author 24</em></p><p>First warrant.</p><p>Second warrant.</p></div>',
      doc(),
    );
    expect(texts).toEqual(["First warrant. Second warrant."]);
  });

  it("reads only paragraphs after an hr when the card has a divider", () => {
    const texts = cardVoiceTexts(
      "Tag 24",
      '<div class="debate-card"><p>Before the cut.</p><hr /><p>After the cut.</p></div>',
      doc(),
    );
    expect(texts).toEqual(["Tag 24.", "After the cut."]);
  });

  it("skips stats paragraphs in the body fallback", () => {
    const texts = cardVoiceTexts(
      undefined,
      '<p class="stats">12 words</p><p>Keep this warrant.</p>',
      doc(),
    );
    expect(texts).toEqual(["Keep this warrant."]);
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

  it("returns empty when there are no underline or mark runs", () => {
    const document = doc();
    const root = document.createElement("div");
    root.innerHTML = "<p>plain only</p>";
    expect(underlinedCardText(root)).toBe("");
  });
});
