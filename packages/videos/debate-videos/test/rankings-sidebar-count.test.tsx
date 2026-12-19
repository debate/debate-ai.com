/**
 * @fileoverview Rankings sidebar row shows the same abbreviated season-entry
 * badge style as Lectures (`formatCount`).
 */

import { describe, it, expect, vi } from "vite-plus/test";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement, type ComponentProps } from "react";
import { formatCount } from "@debate-ai/rankings/src/format-count";

vi.mock("next/image", () => ({
  default: ({ src, alt, className }: { src: unknown; alt?: string; className?: string }) => {
    const resolved = typeof src === "string" ? src : (src as { src: string }).src;
    return createElement("img", { src: resolved, alt, className });
  },
}));

vi.mock("next/link", () => ({
  default: ({ href, children, className }: { href: string; children?: unknown; className?: string }) =>
    createElement("a", { href, className }, children as never),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/videos",
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@debate-ai/rankings/src/leaderboard/hooks/useSeasonRankingsSidebarCount", () => ({
  useSeasonRankingsSidebarCount: () => undefined,
}));

const { VideoSidebarTree } = await import(
  "../src/components/navigation/sidebar-nav/VideoSidebarTree"
);

function renderSidebar(overrides: Partial<ComponentProps<typeof VideoSidebarTree>> = {}): string {
  return renderToStaticMarkup(
    createElement(VideoSidebarTree, {
      counts: { rounds: 12, lectures: 23000 },
      ...overrides,
    }),
  );
}

describe("Rankings sidebar count badge", () => {
  it("shows the season entry total beside Rankings in the same style as Lectures", () => {
    const rankingsTotal = 23_000;
    const html = renderSidebar({
      rankingsCount: rankingsTotal,
      counts: { rounds: 12, lectures: 23_000 },
    });
    const badge = formatCount(rankingsTotal);
    expect(badge).toBe("23k");
    // Lectures badge (learning row) and Rankings badge (debates row) both use formatCount.
    expect(html).toMatch(new RegExp(`Lectures[\\s\\S]*?>${badge}<`));
    expect(html).toMatch(new RegExp(`Rankings[\\s\\S]*?>${badge}<`));
    expect(html).toContain('href="/rank"');
  });

  it("omits the Rankings badge when the count is unset or zero", () => {
    const without = renderSidebar({ rankingsCount: 0 });
    const unset = renderSidebar();
    // The Rankings row is the /rank link; no count span after its title.
    expect(without).toMatch(/href="\/rank"[^>]*>[\s\S]*?>Rankings<\/h2><\/a>/);
    expect(unset).toMatch(/href="\/rank"[^>]*>[\s\S]*?>Rankings<\/h2><\/a>/);
    expect(without).not.toMatch(/href="\/rank"[^>]*>[\s\S]*?>Rankings<\/h2><span/);
    expect(unset).not.toMatch(/href="\/rank"[^>]*>[\s\S]*?>Rankings<\/h2><span/);
  });
});
