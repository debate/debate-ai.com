/**
 * @fileoverview The all-time rankings links sit inside the Greatest of
 * All-Time banner, two on each side of the trophy, and point at the all-time
 * rankings of each of the four event tabs.
 */

import { describe, it, expect } from "vite-plus/test";
import { renderToStaticMarkup } from "react-dom/server";
import {
  GoatRankingsLinks,
  goatRankingsHref,
  goatRankingsTabsForSide,
} from "../src/components/navigation/category-gallery/GoatRankingsLinks";
import { GoatSparklesHeading } from "../src/components/navigation/category-gallery/GoatSparklesHeading";

const LINKS: [string, string][] = [
  ["college-policy", "College Policy"],
  ["VCX", "HS Policy"],
  ["VPF", "Forum"],
  ["VLD", "Individual"],
];

function linkPattern(format: string, label: string) {
  return new RegExp(`<a[^>]*href="/rank/${format}\\?season=all-time"[^>]*>${label}</a>`);
}

describe("GoatRankingsLinks", () => {
  it("builds the all-time rankings address of a format", () => {
    expect(goatRankingsHref("VCX")).toBe("/rank/VCX?season=all-time");
    expect(goatRankingsHref("NDT")).toBe("/rank/college-policy?season=all-time");
  });

  it("splits the four events two and two around the trophy", () => {
    expect(goatRankingsTabsForSide("left").map((t) => t.label)).toEqual(["College Policy", "HS Policy"]);
    expect(goatRankingsTabsForSide("right").map((t) => t.label)).toEqual(["Forum", "Individual"]);
  });

  it("renders College Policy and HS Policy on the left, labelled as the rankings tabs are", () => {
    const html = renderToStaticMarkup(<GoatRankingsLinks side="left" />);
    expect(html).toMatch(linkPattern("college-policy", "College Policy"));
    expect(html).toMatch(linkPattern("VCX", "HS Policy"));
    expect(html.match(/<a /g)).toHaveLength(2);
  });

  it("renders Forum and Individual on the right", () => {
    const html = renderToStaticMarkup(<GoatRankingsLinks side="right" />);
    expect(html).toMatch(linkPattern("VPF", "Forum"));
    expect(html).toMatch(linkPattern("VLD", "Individual"));
    expect(html.match(/<a /g)).toHaveLength(2);
  });

  it("gives each side an accessible name and no visible label", () => {
    const left = renderToStaticMarkup(<GoatRankingsLinks side="left" />);
    const right = renderToStaticMarkup(<GoatRankingsLinks side="right" />);
    expect(left).toMatch(/<nav[^>]*aria-label="Greatest of all time rankings: College Policy and HS Policy"/);
    expect(right).toMatch(/<nav[^>]*aria-label="Greatest of all time rankings: Forum and Individual"/);
    expect(left).not.toContain("GOAT rankings");
  });

  it("wraps on narrow screens and aligns toward the trophy from sm up", () => {
    expect(renderToStaticMarkup(<GoatRankingsLinks side="left" />)).toMatch(
      /<nav[^>]*class="[^"]*flex-wrap[^"]*sm:justify-end/,
    );
    expect(renderToStaticMarkup(<GoatRankingsLinks side="right" />)).toMatch(
      /<nav[^>]*class="[^"]*flex-wrap[^"]*sm:justify-start/,
    );
  });
});

describe("GoatSparklesHeading rankings links", () => {
  it("shows all four links inside the banner, around the trophy button", () => {
    const html = renderToStaticMarkup(<GoatSparklesHeading />);
    for (const [format, label] of LINKS) {
      expect(html).toMatch(linkPattern(format, label));
    }
    expect(html.match(/<a [^>]*href="\/rank\//g)).toHaveLength(4);

    expect(html).toContain('aria-label="Hall of Fame"');
    expect(html).toContain('href="/videos/goat"');
  });

  it("puts the left pair before the right pair in the same row as the trophy", () => {
    const html = renderToStaticMarkup(<GoatSparklesHeading />);
    const row = html.match(/<div class="[^"]*sm:grid-cols-\[1fr_auto_1fr\][^"]*">/);
    expect(row).not.toBeNull();
    const fromRow = html.slice(row!.index);
    expect(fromRow.indexOf("College Policy")).toBeLessThan(fromRow.indexOf("Forum"));
    expect(fromRow).toContain("sm:col-start-1");
    expect(fromRow).toContain("sm:col-start-3");
  });
});
