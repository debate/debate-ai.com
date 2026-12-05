/**
 * @fileoverview The Greatest of All-Time trophy sits in a matching badge card
 * frame in front of the College Policy format badge.
 */

import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";

vi.mock("next/image", () => ({
  default: ({ src, alt, className }: { src: unknown; alt?: string; className?: string }) =>
    createElement("img", {
      src: typeof src === "string" ? src : (src as { src: string })?.src,
      alt,
      className,
    }),
}));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children?: unknown }) =>
    createElement("a", { href }, children as never),
}));

const { FormatBadgeCards, FORMAT_BADGE_CARD_CLASS } = await import(
  "../src/components/navigation/category-gallery/FormatBadgeCards"
);

describe("GOAT trophy before College Policy badge", () => {
  it("places the celebrate trophy button before the College Policy card", () => {
    const html = renderToStaticMarkup(createElement(FormatBadgeCards, {}));
    const trophy = html.indexOf('aria-label="Celebrate the Greatest of All-Time trophy"');
    const college = html.indexOf('href="/videos/college"');
    expect(trophy).toBeGreaterThan(-1);
    expect(college).toBeGreaterThan(-1);
    expect(trophy).toBeLessThan(college);
    expect(html).toContain('alt="Greatest of All-Time trophy"');
    expect(html).toContain("goat-trophy-fx");
  });

  it("wraps the GOAT trophy in the same bordered card frame as the format badges", () => {
    const html = renderToStaticMarkup(
      createElement(FormatBadgeCards, { counts: { topPicks: 88, college: 12 } }),
    );
    const frameClass = FORMAT_BADGE_CARD_CLASS.split(" ")[0];
    expect(html).toContain(frameClass);
    expect(html).toContain("border-[0.75px]");
    expect(html).toContain("rounded-lg");
    expect(html).toContain(">GOAT<");
    expect(html).toContain(">88<");
    expect(html).not.toContain("rounded-full focus:outline-none");
    const trophy = html.indexOf('aria-label="Celebrate the Greatest of All-Time trophy"');
    const goatLabel = html.indexOf(">GOAT<");
    const college = html.indexOf('href="/videos/college"');
    expect(goatLabel).toBeGreaterThan(trophy);
    expect(goatLabel).toBeLessThan(college);
  });

  it("keeps College Policy first among the format cards", () => {
    const html = renderToStaticMarkup(createElement(FormatBadgeCards, {}));
    const college = html.indexOf('href="/videos/college"');
    const policy = html.indexOf('href="/videos/policy"');
    expect(college).toBeLessThan(policy);
  });
});
