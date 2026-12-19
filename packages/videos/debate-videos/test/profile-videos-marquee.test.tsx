// @vitest-environment jsdom
/**
 * @fileoverview A school page's videos marquee shows each round as the
 * Videos page's card: both teams, the round, the year and what each side ran, not just the
 * upload's title.
 */

import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { flush, mount, type Mounted } from "./helpers/mount";
import { ProfileVideosMarqueeRow, arrowStep, wrapOffset } from "../src/panels/ProfileVideosMarquee";
import type { VideoType } from "../src/types/videos";

let view: Mounted | null = null;
afterEach(async () => {
  await view?.unmount();
  view = null;
  vi.unstubAllGlobals();
});

const round = (id: string): VideoType =>
  [id, "upload title", "2025-03-30", "Channel", 100, "", 1, "NDT", "Finals", "Harker LL", "Damien AS", true, "3-0 Aff", "Space", "Cap K"] as unknown as VideoType;

describe("ProfileVideosMarqueeRow", () => {
  it("renders the formatted round cards, twice for the loop, the copy inert", async () => {
    view = await mount(<ProfileVideosMarqueeRow videos={[round("a1"), round("b2")]} label="Harker" />);
    const lists = view.container.querySelectorAll("ul");
    expect(lists).toHaveLength(2);
    expect(lists[1].hasAttribute("inert")).toBe(true);
    const first = lists[0].textContent ?? "";
    expect(first).toContain("Harker");
    expect(first).toContain("Damien");
    // The year as the card shows it, and what each side ran.
    expect(first).toContain("'25");
    expect(first).toContain("Space");
    // "Cap K" shows as a K category badge beside "Cap".
    expect(first).toContain("Cap");
    expect(lists[0].querySelector('[title="K argument"]')?.textContent).toBe("K");
  });

  it("leaves out each video's length", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ durations: { dur1: 3600 } }), { status: 200 })),
    );
    view = await mount(<ProfileVideosMarqueeRow videos={[round("dur1")]} label="Harker" />);
    await flush(() => new Promise((resolve) => setTimeout(resolve, 10)));
    expect(view.container.querySelector('[title^="Duration"]')).toBeNull();
    expect(view.container.textContent).not.toContain("1:00:00");
  });

  it("renders nothing without videos", async () => {
    view = await mount(<ProfileVideosMarqueeRow videos={[]} label="Harker" />);
    expect(view.container.querySelector("[data-profile-videos-marquee]")).toBeNull();
  });

  it("has left and right arrows over a hand-scrollable row", async () => {
    view = await mount(<ProfileVideosMarqueeRow videos={[round("a1")]} label="Harker" />);
    expect(view.container.querySelector('[aria-label="Scroll videos left"]')).not.toBeNull();
    expect(view.container.querySelector('[aria-label="Scroll videos right"]')).not.toBeNull();
    expect(view.container.querySelector(".overflow-x-auto")).not.toBeNull();
  });

  it("wraps offsets into one copy and steps most of a screen", () => {
    expect(wrapOffset(1250, 1000)).toBe(250);
    expect(wrapOffset(-100, 1000)).toBe(900);
    expect(arrowStep(1000)).toBe(800);
    expect(arrowStep(100)).toBe(300);
  });
});
