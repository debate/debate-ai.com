// @vitest-environment jsdom
/**
 * @fileoverview The two small video panels the rankings pages embed: the
 * who-debated-whom card's links (loading, nothing found, capped list, the
 * pairing filter) and a team or school profile's video grid (what it asks
 * the feed for, its count line, refinement chip, empty / error states and
 * "Load more"). The feed, the grid and the page state are stubbed.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import type { VideoType } from "../src/types/videos";

const feed = vi.hoisted(() => ({
  current: {} as Record<string, unknown>,
  calls: [] as Record<string, unknown>[],
}));
vi.mock("../src/hooks/useVideoFeed", () => ({
  useVideoFeed: (filters: Record<string, unknown>) => {
    feed.calls.push(filters);
    return feed.current;
  },
}));

const actions = vi.hoisted(() => ({ toggleFavorite: vi.fn(), hideVideo: vi.fn(), unhideVideo: vi.fn() }));
vi.mock("../src/hooks/useVideoState", () => ({
  useVideoState: () => ({
    state: { showThumbnails: false, videoContainerRef: { current: null }, favorites: new Set(["fav"]), hiddenVideos: new Set(["hid"]) },
    actions,
  }),
}));

const stacksFor = vi.hoisted(() => ({ lastVideos: null as unknown }));
vi.mock("../src/hooks/useVideoStacks", () => ({
  useVideoStacks: (videos: unknown) => {
    stacksFor.lastVideos = videos;
    return { stack: [] };
  },
}));

const gridProps = vi.hoisted(() => ({ current: null as Record<string, unknown> | null }));
vi.mock("../src/components/videos/grid/VideoGrid", () => ({
  VideoGrid: (props: Record<string, unknown>) => {
    gridProps.current = props;
    return createElement("div", { "data-testid": "grid" }, `${(props.videos as unknown[]).length} videos`);
  },
}));

vi.mock("../src/panels/ProfileVideosMarquee", () => ({
  ProfileVideosMarquee: () => createElement("div", { "data-testid": "marquee" }),
}));

vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: unknown }) => createElement("a", { href, ...props }, children as never),
}));

const { HeadToHeadVideos } = await import("../src/panels/HeadToHeadVideos");
const { ProfileVideos } = await import("../src/panels/ProfileVideos");
const { mount, click } = await import("./helpers/mount");

function round(id: string, over: { title?: string; tournament?: string | null; level?: string | null; aff?: string; neg?: string } = {}): VideoType {
  return [
    id,
    over.title ?? `${id} title`,
    "2025-03-01",
    "Channel",
    10,
    "",
    4,
    over.tournament === undefined ? "NDT" : over.tournament,
    over.level === undefined ? "Finals" : over.level,
    over.aff ?? "Emory GY",
    over.neg ?? "Michigan ES",
  ] as VideoType;
}

function setFeed(over: Record<string, unknown>) {
  feed.current = {
    videos: [],
    total: 0,
    isLoading: false,
    isLoadingMore: false,
    hasMore: false,
    errorMessage: "",
    loadMore: vi.fn(),
    ...over,
  };
}

beforeEach(() => {
  feed.calls = [];
  gridProps.current = null;
  setFeed({});
});

afterEach(() => {
  document.body.innerHTML = "";
});

describe("HeadToHeadVideos", () => {
  const render = (props: Partial<Parameters<typeof HeadToHeadVideos>[0]> = {}) =>
    mount(createElement(HeadToHeadVideos, { competitors: ["emory"], styles: [], ...props } as never)).then((m) => m.container);

  it("asks the feed for the newest rounds of the competitors, any style when none is chosen", async () => {
    await render({ competitors: ["emory", "michigan"], styles: [1, 2] as never });
    expect(feed.calls.at(-1)).toMatchObject({ source: "round", competitors: ["emory", "michigan"], styles: [1, 2], sort: "Recency", pageSize: 24, enabled: true });
    await render({ styles: [] });
    expect(feed.calls.at(-1)).toMatchObject({ styles: null });
  });

  it("does not fetch without competitors", async () => {
    await render({ competitors: [] });
    expect(feed.calls.at(-1)).toMatchObject({ enabled: false });
  });

  it("shows a busy note while loading", async () => {
    setFeed({ isLoading: true });
    const c = await render();
    expect(c.textContent).toBe("Looking for videos…");
    expect(c.querySelector("[aria-busy]")).not.toBeNull();
  });

  it("renders nothing when no round matches", async () => {
    expect((await render()).innerHTML).toBe("");
  });

  it("links each round to its page, labelled by tournament and round, or by title as a fallback", async () => {
    setFeed({
      videos: [round("aaaaaaaaaaa"), round("bbbbbbbbbbb", { tournament: null, level: null, title: "Untagged round" }), round("ccccccccccc", { level: null })],
      total: 3,
    });
    const links = Array.from((await render()).querySelectorAll("a"));
    expect(links.map((a) => a.textContent)).toEqual(["NDT · Finals", "Untagged round", "NDT"]);
    expect(links[0].getAttribute("href")).toMatch(/^\//);
    expect(links[1].getAttribute("title")).toBe("Untagged round");
  });

  it("lists at most five, and shows the total only when more exist than are listed", async () => {
    const videos = Array.from({ length: 8 }, (_, i) => round(`vid${i}aaaaaaa`.slice(0, 11)));
    setFeed({ videos, total: 8 });
    const c = await render();
    expect(c.querySelectorAll("li")).toHaveLength(5);
    expect(c.querySelector("p")!.textContent).toContain("· 8");

    setFeed({ videos: videos.slice(0, 2), total: 2 });
    const few = await render();
    expect(few.querySelectorAll("li")).toHaveLength(2);
    expect(few.querySelector("p")!.textContent).not.toContain("·");
  });

  it("keeps only rounds between the pair when the card requires both teams", async () => {
    setFeed({
      videos: [round("aaaaaaaaaaa"), round("bbbbbbbbbbb", { aff: "Emory GY", neg: "Kansas BT" })],
      total: 2,
    });
    const c = await render({ requireGroups: [["emory gy"], ["michigan es"]] });
    expect(c.querySelectorAll("li")).toHaveLength(1);

    expect((await render({ requireGroups: [["emory gy"], ["nobody xx"]] })).innerHTML).toBe("");
  });
});

describe("ProfileVideos", () => {
  const search = { competitors: ["harker"], styles: [2], label: "Harker" } as never;
  const render = (props: Record<string, unknown> = {}) => mount(createElement(ProfileVideos, { search, ...props } as never));

  it("renders the marquee for the marquee variant and none of the grid", async () => {
    const { container } = await render({ variant: "marquee" });
    expect(container.querySelector('[data-testid="marquee"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="grid"]')).toBeNull();
    expect(feed.calls).toHaveLength(0);
  });

  it("asks the feed for the search's rounds, newest first, and only when it names competitors", async () => {
    await render();
    expect(feed.calls.at(-1)).toMatchObject({ source: "round", competitors: ["harker"], styles: [2], q: "", sort: "Recency", enabled: true });
    await render({ search: { competitors: [], styles: [], label: "Nobody" } });
    expect(feed.calls.at(-1)).toMatchObject({ enabled: false });
  });

  it("counts the matches under the search's label and hands the grid the videos", async () => {
    setFeed({ videos: [round("aaaaaaaaaaa"), round("bbbbbbbbbbb")], total: 17 });
    const { container } = await render();
    expect(container.textContent).toContain("17 matching “Harker”");
    expect(container.querySelector('[data-testid="grid"]')!.textContent).toBe("2 videos");
    expect(gridProps.current).toMatchObject({ showThumbnails: false, showFullDate: true, stacks: { stack: [] } });
    expect(stacksFor.lastVideos).toBe((feed.current as { videos: unknown }).videos);
    (gridProps.current!.onToggleFavorite as () => void)();
    (gridProps.current!.onHideVideo as () => void)();
    (gridProps.current!.onUnhideVideo as () => void)();
    expect(actions.toggleFavorite).toHaveBeenCalled();
    expect(actions.hideVideo).toHaveBeenCalled();
    expect(actions.unhideVideo).toHaveBeenCalled();
  });

  it("says it is searching while the first page loads", async () => {
    setFeed({ isLoading: true });
    expect((await render()).container.textContent).toContain("Searching…");
  });

  it("explains an empty result and shows a feed error instead of the grid", async () => {
    const empty = await render();
    expect(empty.container.textContent).toContain("No videos found.");
    expect(empty.container.querySelector('[data-testid="grid"]')).toBeNull();

    setFeed({ errorMessage: "The library is down" });
    const failed = await render();
    expect(failed.container.textContent).toContain("The library is down");
    expect(failed.container.textContent).not.toContain("No videos found.");
  });

  it("refines the feed by a clicked badge, and the chip clears it", async () => {
    setFeed({ videos: [round("aaaaaaaaaaa")], total: 1 });
    const { container } = await render();
    expect(container.querySelector("button")).toBeNull();

    const { act } = await import("react");
    await act(async () => (gridProps.current!.onBadgeClick as (t: string) => void)("NDT"));
    expect(feed.calls.at(-1)).toMatchObject({ q: "NDT" });
    const chip = container.querySelector("button")!;
    expect(chip.textContent).toContain("NDT");

    await click(chip);
    expect(feed.calls.at(-1)).toMatchObject({ q: "" });
    expect(container.querySelector("button")).toBeNull();
  });

  it("offers Load more only when there are further pages, and disables it while one loads", async () => {
    setFeed({ videos: [round("aaaaaaaaaaa")], total: 40, hasMore: true });
    const more = await render();
    const button = Array.from(more.container.querySelectorAll("button")).find((b) => b.textContent === "Load more")!;
    await click(button);
    expect((feed.current as { loadMore: ReturnType<typeof vi.fn> }).loadMore).toHaveBeenCalledTimes(1);

    setFeed({ videos: [round("aaaaaaaaaaa")], total: 40, hasMore: true, isLoadingMore: true });
    const loading = await render();
    const busy = Array.from(loading.container.querySelectorAll("button")).find((b) => b.textContent === "Loading…") as HTMLButtonElement;
    expect(busy.disabled).toBe(true);

    setFeed({ videos: [round("aaaaaaaaaaa")], total: 1 });
    expect((await render()).container.textContent).not.toContain("Load more");
  });
});
