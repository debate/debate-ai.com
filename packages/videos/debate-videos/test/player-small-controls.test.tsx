// @vitest-environment jsdom
/**
 * @fileoverview Small player-adjacent pieces: the popout's synced subtitles,
 * the slow-spread speed toggle, the lettered format badges and the sidebar
 * rail's in-memory expanded flag.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createElement } from "react";

const sendYouTubeCommand = vi.hoisted(() => vi.fn());
vi.mock("../src/state/videoPlayerStore", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/state/videoPlayerStore")>()),
  sendYouTubeCommand,
}));

const { PlayerSubtitles } = await import("../src/components/videos/player/PlayerSubtitles");
const { SlowSpreadButton, SLOW_SPREAD_RATE } = await import("../src/components/videos/player/SlowSpreadButton");
const { useVideoPlayerStore } = await import("../src/state/videoPlayerStore");
const { IconFormatNDT, IconFormatVP, IconFormatPF, IconFormatLD } = await import(
  "../src/components/navigation/sidebar-nav/FormatBadgeIcons"
);
const rail = await import("../src/ui/layout/sidebar-rail");
const { mount, click, flush, renderHook } = await import("./helpers/mount");

afterEach(() => {
  document.body.innerHTML = "";
});

describe("PlayerSubtitles", () => {
  const sentences = [
    { text: "First sentence here", start: 0, duration: 4 },
    { text: "Second sentence", start: 5, duration: 4 },
    { text: "Third", start: 10, duration: 2 },
  ];
  let scrollIntoView: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView as never;
  });

  it("renders nothing without sentences", async () => {
    const { container } = await mount(createElement(PlayerSubtitles, { sentences: [], currentTime: 3, onSeek: vi.fn() }));
    expect(container.innerHTML).toBe("");
  });

  it("highlights the last sentence that has started and scrolls it into view", async () => {
    const { container } = await mount(createElement(PlayerSubtitles, { sentences, currentTime: 6, onSeek: vi.fn() }));
    const lines = Array.from(container.querySelectorAll("button"));
    expect(lines.map((l) => l.className.includes("bg-primary/10"))).toEqual([false, true, false]);
    expect(scrollIntoView).toHaveBeenCalledWith({ block: "center", behavior: "smooth" });
  });

  it("highlights nothing and does not scroll before the first sentence starts", async () => {
    const late = [{ text: "Later", start: 8, duration: 2 }];
    const { container } = await mount(createElement(PlayerSubtitles, { sentences: late, currentTime: 2, onSeek: vi.fn() }));
    expect(container.querySelector("button")!.className).not.toContain("bg-primary/10");
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it("seeks to the start of the sentence that was clicked and follows playback", async () => {
    const onSeek = vi.fn();
    const mounted = await mount(createElement(PlayerSubtitles, { sentences, currentTime: 0, onSeek }));
    await click(mounted.container.querySelectorAll("button")[2]);
    expect(onSeek).toHaveBeenCalledWith(10);

    scrollIntoView.mockClear();
    await mounted.rerender(createElement(PlayerSubtitles, { sentences, currentTime: 11, onSeek }));
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
  });
});

describe("SlowSpreadButton", () => {
  beforeEach(() => {
    sendYouTubeCommand.mockReset();
    useVideoPlayerStore.setState({ playbackRate: 1 });
  });

  it("slows to 75% and tells the embed, then returns to normal speed", async () => {
    const { container } = await mount(createElement(SlowSpreadButton));
    const button = () => container.querySelector("button")!;
    expect(button().getAttribute("aria-label")).toBe("Slow down speech rate");

    await click(button());
    expect(SLOW_SPREAD_RATE).toBe(0.75);
    expect(useVideoPlayerStore.getState().playbackRate).toBe(0.75);
    expect(sendYouTubeCommand).toHaveBeenLastCalledWith("setPlaybackRate", [0.75]);
    expect(button().getAttribute("aria-label")).toBe("Normal speed");

    await click(button());
    expect(useVideoPlayerStore.getState().playbackRate).toBe(1);
    expect(sendYouTubeCommand).toHaveBeenLastCalledWith("setPlaybackRate", [1]);
    expect(button().getAttribute("aria-label")).toBe("Slow down speech rate");
  });

  it("reads any non-1 rate as slowed, so one click restores normal speed", async () => {
    useVideoPlayerStore.setState({ playbackRate: 1.5 });
    const { container } = await mount(<SlowSpreadButton size="md" />);
    expect(container.querySelector("button")!.getAttribute("aria-label")).toBe("Normal speed");
    await click(container.querySelector("button")!);
    expect(useVideoPlayerStore.getState().playbackRate).toBe(1);
  });

  it("uses the same neutral active styling as other player controls, not red", async () => {
    const { container } = await mount(createElement(SlowSpreadButton));
    const button = () => container.querySelector("button")!;
    expect(button().className).not.toMatch(/text-red/);
    await click(button());
    expect(button().className).not.toMatch(/text-red/);
    expect(button().getAttribute("aria-pressed")).toBe("true");
    expect(button().className).toMatch(/text-primary/);
  });
});

describe("format badge icons", () => {
  it("draws each format's letters on a 5:3 canvas with auto width", async () => {
    const badges = { NDT: IconFormatNDT, CX: IconFormatVP, PF: IconFormatPF, LD: IconFormatLD };
    for (const [letters, Icon] of Object.entries(badges)) {
      const { container } = await mount(createElement(Icon as never, { className: "h-4" }));
      const svg = container.querySelector("svg")!;
      expect(svg.querySelector("text")!.textContent).toBe(letters);
      expect(svg.getAttribute("viewBox")).toBe("0 0 280 168");
      expect(svg.getAttribute("class")).toContain("h-4");
      expect(svg.getAttribute("class")).toContain("w-auto");
    }
  });

  it("drops Lucide-only props so they never reach the DOM", async () => {
    const { container } = await mount(
      createElement(IconFormatPF as never, { size: 32, color: "red", strokeWidth: 3, absoluteStrokeWidth: true, "data-x": "1" }),
    );
    const svg = container.querySelector("svg")!;
    expect(svg.getAttribute("width")).toBe("280");
    for (const name of ["size", "color", "strokewidth", "absolutestrokewidth"]) expect(svg.hasAttribute(name)).toBe(false);
    expect(svg.getAttribute("data-x")).toBe("1");
    expect((IconFormatLD as { displayName?: string }).displayName).toBe("IconFormatLD");
  });
});

describe("sidebar rail expanded flag", () => {
  afterEach(() => rail.setSidebarRailExpanded(false));

  it("is collapsed by default, with a labelled 96px rail", () => {
    expect(rail.readSidebarRailExpanded()).toBe(false);
    expect(rail.SIDEBAR_RAIL_WIDTH).toBe(96);
  });

  it("notifies subscribed components when it changes, but not when set to the same value", async () => {
    let renders = 0;
    const hook = await renderHook(() => {
      renders += 1;
      return rail.useSidebarRailExpanded();
    });
    expect(hook.result.current).toBe(false);

    const before = renders;
    await flush(() => rail.setSidebarRailExpanded(false));
    expect(renders).toBe(before);

    await flush(() => rail.setSidebarRailExpanded(true));
    expect(hook.result.current).toBe(true);
    expect(rail.readSidebarRailExpanded()).toBe(true);

    await hook.unmount();
    const after = renders;
    rail.setSidebarRailExpanded(false);
    expect(renders).toBe(after);
  });
});
