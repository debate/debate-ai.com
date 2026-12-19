/**
 * @fileoverview The Hall of Fame trophy sits in a matching badge card
 * frame in front of the College Policy format badge.
 */

import { describe, it, expect, vi } from "vite-plus/test";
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
  default: ({
    href,
    children,
    className,
    "aria-label": ariaLabel,
  }: {
    href: string;
    children?: unknown;
    className?: string;
    "aria-label"?: string;
  }) => createElement("a", { href, className, "aria-label": ariaLabel }, children as never),
}));

const { FormatBadgeCards, FORMAT_BADGE_CARD_CLASS } = await import(
  "../src/components/navigation/category-gallery/FormatBadgeCards"
);
const { VIDEO_GOAT_LINK } = await import(
  "../src/components/navigation/sidebar-nav/sidebar-video-links"
);

describe("Hall of Fame trophy before College Policy badge", () => {
  it("links the Hall of Fame card to /videos/goat before College Policy", () => {
    const html = renderToStaticMarkup(createElement(FormatBadgeCards, {}));
    const goat = html.indexOf(`href="${VIDEO_GOAT_LINK.href}"`);
    const college = html.indexOf('href="/videos/college"');
    expect(VIDEO_GOAT_LINK.href).toBe("/videos/goat");
    expect(VIDEO_GOAT_LINK.title).toBe("Hall of Fame");
    expect(goat).toBeGreaterThan(-1);
    expect(college).toBeGreaterThan(-1);
    expect(goat).toBeLessThan(college);
    expect(html).toContain(`aria-label="${VIDEO_GOAT_LINK.title}"`);
    expect(html).toContain('alt="Greatest of All-Time trophy"');
    expect(html).toContain("goat-trophy-fx");
  });

  it("wraps the Hall of Fame trophy in the same bordered card frame as the format badges", () => {
    const html = renderToStaticMarkup(
      createElement(FormatBadgeCards, { counts: { topPicks: 88, college: 12 } }),
    );
    const frameClass = FORMAT_BADGE_CARD_CLASS.split(" ")[0];
    expect(html).toContain(frameClass);
    expect(html).toContain("border-[0.75px]");
    expect(html).toContain("rounded-lg");
    expect(html).toContain(">Hall of Fame<");
    expect(html).not.toContain(">GOAT<");
    expect(html).toContain(">88<");
    expect(html).not.toContain("rounded-full focus:outline-none");
    // Badge trophy keeps h-24; inline-block makes those dimensions stick.
    expect(html).toContain("inline-block h-24 w-24");
    const goat = html.indexOf(`href="${VIDEO_GOAT_LINK.href}"`);
    const goatLabel = html.indexOf(">Hall of Fame<");
    const college = html.indexOf('href="/videos/college"');
    expect(goatLabel).toBeGreaterThan(goat);
    expect(goatLabel).toBeLessThan(college);
  });

  it("keeps College Policy first among the format cards", () => {
    const html = renderToStaticMarkup(createElement(FormatBadgeCards, {}));
    const college = html.indexOf('href="/videos/college"');
    const policy = html.indexOf('href="/videos/policy"');
    expect(college).toBeLessThan(policy);
  });
});
