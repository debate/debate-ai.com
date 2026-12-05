/**
 * @fileoverview The Greatest of All-Time trophy button sits in front of the
 * College Policy format badge in the main categories row.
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

const { FormatBadgeCards } = await import(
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

  it("keeps College Policy first among the format cards", () => {
    const html = renderToStaticMarkup(createElement(FormatBadgeCards, {}));
    const college = html.indexOf('href="/videos/college"');
    const policy = html.indexOf('href="/videos/policy"');
    expect(college).toBeLessThan(policy);
  });
});
