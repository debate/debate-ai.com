/**
 * @fileoverview The one rating badge component: plain-text "Master" 6.0-7.4, silver "Elite" 7.5-8.9, gold
 * "Legend" 9.0-9.9, diamond "Perfect 10" at 10.0, nothing below 6.0.
 */

import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { RatingBadge, RATING_BADGE_CLASS, ratingBadgeTitle } from "../src/leaderboard/RatingBadge";
import { RatingDigits } from "../src/leaderboard/RatingDigits";

const badge = (rating: number | null | undefined, className?: string) =>
  renderToStaticMarkup(createElement(RatingBadge, { rating, className }));

describe("RatingBadge", () => {
  it("renders nothing below 6.0, for NaN and for missing ratings", () => {
    expect(badge(59)).toBe("");
    expect(badge(58)).toBe("");
    expect(badge(0)).toBe("");
    expect(badge(Number.NaN)).toBe("");
    expect(badge(undefined)).toBe("");
    expect(badge(null)).toBe("");
  });

  it("says Master as plain small text from 6.0 through 7.4, with no fill, border or icon", () => {
    for (const rating of [60, 65, 74, 74.4]) {
      const html = badge(rating);
      expect(html).toContain(">Master<");
      expect(html).toContain('data-rating-tier="bronze"');
      expect(html).toContain("text-[8px]");
      expect(html).not.toMatch(/\b(bg-|border|rounded|px-1|py-px)/);
      expect(html).not.toContain("<svg");
    }
    expect(badge(75)).not.toContain(">Master<");
    expect(badge(59.4)).toBe("");
    expect(badge(59.96)).toContain(">Master<");
  });

  it("uses a smaller font for Master than for the boxed badges", () => {
    expect(badge(65)).toContain("text-[8px]");
    for (const rating of [80, 95, 100]) {
      expect(badge(rating)).toContain("text-[9px]");
      expect(badge(rating)).not.toContain("text-[8px]");
    }
  });

  it("says Elite on a silver background from 7.5 through 8.9", () => {
    for (const rating of [75, 74.9, 80, 85, 89, 89.4]) {
      const html = badge(rating);
      expect(html).toContain(">Elite<");
      expect(html).toContain('data-rating-tier="silver"');
      expect(html).toContain("bg-slate-300");
      expect(html).not.toContain("bg-amber-400");
    }
  });

  it("says Legend on a gold background from 9.0 through 9.9", () => {
    for (const rating of [90, 95, 99, 99.6]) {
      const html = badge(rating);
      expect(html).toContain(">Legend<");
      expect(html).toContain('data-rating-tier="gold"');
      expect(html).toContain("bg-amber-400");
      expect(html).not.toContain("bg-slate-300");
    }
  });

  it("says Perfect 10 with a diamond style at 10.0", () => {
    const html = badge(100);
    expect(html).toContain(">Perfect 10<");
    expect(html).toContain('data-rating-tier="diamond"');
    expect(html).toContain("from-cyan-200");
    expect(html).not.toContain("bg-amber-400");
    expect(html).not.toContain("bg-slate-300");
    expect(html).toContain('aria-label="Perfect 10 (diamond), rating 10.0"');
  });

  it("labels the tier and the rating it came from", () => {
    expect(ratingBadgeTitle("gold", 99.6)).toBe("Legend (gold), rating 9.9");
    expect(badge(65)).toContain('aria-label="Master (bronze), rating 6.5"');
    expect(badge(84)).toContain('aria-label="Elite (silver), rating 8.4"');
    expect(badge(84)).toContain('data-rating="8.4"');
  });

  it("uses a dark-on-light pair in both themes and takes extra classes", () => {
    expect(RATING_BADGE_CLASS.bronze).toMatch(/^text-slate-700 dark:text-slate-300$/);
    for (const [tier, classes] of Object.entries(RATING_BADGE_CLASS)) {
      if (tier === "bronze") continue;
      expect(classes).toMatch(/text-(amber-950|slate-900|slate-950)/);
      expect(classes).toContain("dark:border-");
      expect(classes).toContain("dark:text-");
    }
    expect(badge(95, "mt-2")).toContain("mt-2");
  });

  it("matches the digits printed beside it, 10.0 only for the cap", () => {
    const digits = (value: number) => renderToStaticMarkup(createElement(RatingDigits, { value }));
    expect(digits(100)).toContain('aria-label="10.0"');
    expect(digits(99.6)).toContain('aria-label="9.9"');
    expect(badge(99.6)).toContain('data-rating-tier="gold"');
    expect(badge(100)).toContain('data-rating-tier="diamond"');
  });
});
