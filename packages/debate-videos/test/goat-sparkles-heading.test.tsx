/**
 * @fileoverview The Greatest of All-Time banner renders its title on the
 * server, before the particle engine has loaded on the client.
 */

import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import {
  GOAT_HEADING_TITLE,
  GoatSparklesHeading,
  TROPHY_EFFECTS,
  pickTrophyEffect,
} from "../src/components/navigation/category-gallery/GoatSparklesHeading";
import {
  GOAT_BANNER_TROPHY_CLASS,
  GOAT_BANNER_TROPHY_PX,
} from "../src/components/navigation/category-gallery/GoatTrophyButton";

describe("GoatSparklesHeading", () => {
  it("renders the All Time Greatest Legends title as the page heading", () => {
    const html = renderToStaticMarkup(<GoatSparklesHeading />);
    expect(GOAT_HEADING_TITLE).toBe("All Time Greatest Legends");
    expect(html).toMatch(/<h1[^>]*>All Time Greatest Legends<\/h1>/);
  });

  it("draws the title in animated dots that stop for reduced motion", () => {
    const html = renderToStaticMarkup(<GoatSparklesHeading />);
    expect(html).toMatch(/<h1[^>]*class="[^"]*goat-dots-title[^"]*text-transparent/);
    expect(html).toContain("@keyframes goat-dots-in");
    expect(html).toMatch(/prefers-reduced-motion: reduce\)\s*\{\s*\.goat-dots-title \{ animation: none; \}/);
  });

  it("shows the trophy-goat icon in the header", () => {
    const html = renderToStaticMarkup(<GoatSparklesHeading />);
    expect(html).toMatch(/<img[^>]*alt="Greatest of All-Time trophy"[^>]*src="data:image\/svg/);
  });

  it("sizes the banner trophy to 160×160 with inline-block so h/w apply", () => {
    expect(GOAT_BANNER_TROPHY_PX).toBe(160);
    expect(GOAT_BANNER_TROPHY_CLASS).toContain("inline-block");
    expect(GOAT_BANNER_TROPHY_CLASS).toContain("h-[160px]");
    expect(GOAT_BANNER_TROPHY_CLASS).toContain("w-[160px]");
    const html = renderToStaticMarkup(<GoatSparklesHeading />);
    expect(html).toContain("inline-block h-[160px] w-[160px]");
    expect(html).toMatch(/width="160"/);
    expect(html).toMatch(/height="160"/);
  });

  it("links the trophy to /videos/goat and stops its effects for reduced motion", () => {
    const html = renderToStaticMarkup(<GoatSparklesHeading />);
    expect(html).toMatch(
      /<a[^>]*href="\/videos\/goat"[^>]*aria-label="Greatest of All-Time"|<a[^>]*aria-label="Greatest of All-Time"[^>]*href="\/videos\/goat"/,
    );
    expect(html).toContain("@keyframes goat-fx-spin");
    expect(html).toMatch(/prefers-reduced-motion: reduce\)\s*\{\s*\.goat-trophy-fx, \.goat-trophy-confetti \{ animation: none !important; \}/);
  });

  it("defines a CSS class for every trophy effect", () => {
    const html = renderToStaticMarkup(<GoatSparklesHeading />);
    for (const effect of TROPHY_EFFECTS) {
      expect(html).toContain(`.goat-trophy-fx-${effect} {`);
    }
  });
});

describe("pickTrophyEffect", () => {
  it("never repeats the previous effect", () => {
    for (const previous of TROPHY_EFFECTS) {
      for (const r of [0, 0.25, 0.5, 0.75, 0.9999]) {
        const next = pickTrophyEffect(previous, () => r);
        expect(next).not.toBe(previous);
        expect(TROPHY_EFFECTS).toContain(next);
      }
    }
  });

  it("can reach every effect from a fresh start", () => {
    const seen = new Set(
      TROPHY_EFFECTS.map((_, i) => pickTrophyEffect(null, () => i / TROPHY_EFFECTS.length)),
    );
    expect(seen.size).toBe(TROPHY_EFFECTS.length);
  });
});
