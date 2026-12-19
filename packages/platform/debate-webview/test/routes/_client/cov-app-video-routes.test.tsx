/** @vitest-environment jsdom */
/**
 * @fileoverview The watch and mini-player routes for hosts without the Worker:
 * both resolve the video from the browser-cached library index.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({
  pathname: "/",
  params: {} as Record<string, string | undefined>,
  rows: null as null | Array<Record<string, unknown>>,
  refresh: vi.fn(),
  stacks: vi.fn(),
  sideTabs: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => mocks.pathname,
  useParams: () => mocks.params,
}));
vi.mock("@debate-ai/videos", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@debate-ai/videos")>()),
  getVideoIndexRows: () => mocks.rows,
  refreshVideoIndex: mocks.refresh,
  queryVideoIndexStacks: mocks.stacks,
  SlowSpreadButton: ({ size }: { size: string }) => <button data-testid="slow-spread">{size}</button>,
  VideoWatchPage: (props: Record<string, any>) => (
    <div data-testid="watch" data-video={props.video[0]} data-stack={JSON.stringify(props.stack)} data-tabs={JSON.stringify(props.sideTabs)}>
      {props.dockSlot}
      {props.accountSlot}
      {props.extraControls}
    </div>
  ),
  VideoMiniPlayer: ({ video, startSeconds }: { video: unknown[]; startSeconds: number }) => (
    <div data-testid="mini" data-video={String(video[0])} data-start={startSeconds} />
  ),
}));
vi.mock("@debate-ai/round/src/panels/featuredSpeechDocsTabs", () => ({ featuredSpeechDocsTabs: (id: string | null) => mocks.sideTabs(id) }));
vi.mock("../../../src/components/layout/CategoryDock", () => ({ CategoryDock: ({ embedded }: { embedded?: boolean }) => <div data-testid="dock" data-embedded={String(embedded)} /> }));
vi.mock("../../../src/components/layout/app-sidebar/sidebar-account", () => ({ SidebarAccount: () => <div data-testid="account" /> }));
vi.mock("@debate-ai/videos-admin/src/components/VideoStaffControls", () => ({
  VideoStaffControls: ({ videoId, isDemo }: { videoId: string; isDemo: boolean }) => (
    <div data-testid="staff" data-id={videoId} data-demo={String(isDemo)} />
  ),
}));

import { videoLibraryRouteHref, videoRouteHref } from "@debate-ai/videos";
import { videoRowToTuple } from "@debate-ai/videos/src/data/video-rows";
import VideoMiniRoute from "../../../src/routes/_client/VideoMiniRoute";
import VideoWatchRoute from "../../../src/routes/_client/VideoWatchRoute";
import { cleanup, flush, installDomShims, mount } from "../../helpers/dom";

function row(videoId: string, extra: Record<string, unknown> = {}) {
  return {
    videoId,
    source: "round",
    title: `Round ${videoId}`,
    publishedAt: "2021-11-05",
    publishedMs: Date.parse("2021-11-05"),
    channel: "Debate Channel",
    viewCount: 10,
    description: "",
    style: 1,
    category: null,
    categoryKey: null,
    tournament: "Dartmouth",
    roundLevel: "Finals",
    affTeam: "Dartmouth SV",
    negTeam: "Michigan PR",
    affWin: true,
    judgeDecision: null,
    arg1ac: null,
    arg2nr: null,
    isTopPick: false,
    speechDocsUrl: null,
    seasonYear: 2022,
    stackKey: null,
    stackPosition: 0,
    searchText: "",
    affTeamLong: null,
    negTeamLong: null,
    ...extra,
  };
}
const tupleOf = (r: ReturnType<typeof row>) => videoRowToTuple(r as never) as never;
const text = () => document.body.textContent;
const byId = (id: string) => document.querySelector<HTMLElement>(`[data-testid=${id}]`);

beforeAll(() => installDomShims());
beforeEach(() => {
  mocks.pathname = "/";
  mocks.params = {};
  mocks.rows = null;
  mocks.refresh.mockResolvedValue(undefined);
  mocks.stacks.mockReturnValue(null);
  mocks.sideTabs.mockImplementation((id: string | null) => [{ id: "tab", for: id }]);
  window.history.replaceState({}, "", "/");
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("VideoWatchRoute", () => {
  const a = row("aaa11111111");
  const b = row("bbb22222222", { affTeam: "Kansas SS", negTeam: "Harvard AB" });

  it("shows a loading message and fetches the library when it is not cached", async () => {
    mocks.refresh.mockImplementation(async () => {
      mocks.rows = [a, b];
    });
    mocks.pathname = videoRouteHref(tupleOf(a));
    mount(<VideoWatchRoute />);
    expect(text()).toContain("Loading video…");
    await flush();
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
    expect(byId("watch")!.dataset.video).toBe("aaa11111111");
  });

  it("does not refetch a library that is already cached", () => {
    mocks.rows = [a];
    mocks.pathname = videoRouteHref(tupleOf(a));
    mount(<VideoWatchRoute />);
    expect(mocks.refresh).not.toHaveBeenCalled();
    expect(byId("watch")).toBeTruthy();
  });

  it("says so when no video matches the address", () => {
    mocks.rows = [a, b];
    mocks.pathname = "/videos/not/a/real/video";
    mount(<VideoWatchRoute />);
    expect(text()).toContain("Video not found.");
    expect(byId("watch")).toBeNull();
  });

  it("matches a round by its canonical address, picking the right one of several", () => {
    mocks.rows = [a, b];
    mocks.pathname = videoRouteHref(tupleOf(b));
    mount(<VideoWatchRoute />);
    expect(byId("watch")!.dataset.video).toBe("bbb22222222");
  });

  it("matches the older /videos/<season>/… library address and the pre-format one", () => {
    mocks.rows = [a, b];
    mocks.pathname = videoLibraryRouteHref(tupleOf(a));
    const view = mount(<VideoWatchRoute />);
    expect(byId("watch")!.dataset.video).toBe("aaa11111111");
    mocks.pathname = videoLibraryRouteHref(tupleOf(b), "season", false);
    view.rerender(<VideoWatchRoute />);
    expect(byId("watch")!.dataset.video).toBe("bbb22222222");
  });

  it("matches a speech view under a video's address", () => {
    mocks.rows = [a, b];
    mocks.pathname = `${videoRouteHref(tupleOf(a))}/2ar/alternatives`;
    mount(<VideoWatchRoute />);
    expect(byId("watch")!.dataset.video).toBe("aaa11111111");
  });

  it("does not treat an unrelated suffix as a speech view", () => {
    mocks.rows = [a];
    mocks.pathname = `${videoRouteHref(tupleOf(a))}/definitely-not-a-speech/x/y/z`;
    mount(<VideoWatchRoute />);
    expect(text()).toContain("Video not found.");
  });

  it("prefers a video whose address this is over one it reads as a speech under", () => {
    mocks.rows = [a, b];
    mocks.pathname = videoRouteHref(tupleOf(b));
    mount(<VideoWatchRoute />);
    expect(byId("watch")!.dataset.video).toBe("bbb22222222");
  });

  it("resolves the legacy /videos/watch/<slug>-<id> address by the id it ends in", () => {
    mocks.rows = [a, b];
    mocks.pathname = "/videos/watch/some-title-bbb22222222";
    mocks.params = { slug: "some-title-bbb22222222" };
    mount(<VideoWatchRoute />);
    expect(byId("watch")!.dataset.video).toBe("bbb22222222");
  });

  it("fills the watch page's slots: embedded dock, account, slow-spread and staff controls", () => {
    const demo = row("ddd44444444", { source: "lecture", style: null, category: "Demo Debates", categoryKey: "demo_debates", title: "Demo Debate: Something" });
    mocks.rows = [demo];
    mocks.pathname = videoRouteHref(tupleOf(demo));
    mount(<VideoWatchRoute />);
    expect(byId("dock")!.dataset.embedded).toBe("true");
    expect(byId("account")).toBeTruthy();
    expect(byId("slow-spread")!.textContent).toBe("md");
    expect(byId("staff")!.dataset.id).toBe("ddd44444444");
    expect(["true", "false"]).toContain(byId("staff")!.dataset.demo);
  });

  it("asks for the side tabs of the resolved video, and none while unresolved", () => {
    mocks.rows = [a];
    mocks.pathname = "/nope";
    const view = mount(<VideoWatchRoute />);
    expect(mocks.sideTabs).toHaveBeenLastCalledWith(null);
    mocks.pathname = videoRouteHref(tupleOf(a));
    view.rerender(<VideoWatchRoute />);
    expect(mocks.sideTabs).toHaveBeenLastCalledWith("aaa11111111");
    expect(JSON.parse(byId("watch")!.dataset.tabs!)).toEqual([{ id: "tab", for: "aaa11111111" }]);
  });

  it("passes the video's stack members when it belongs to a stack, else an empty stack", () => {
    const stacked = row("sss55555555", { stackKey: "sss55555555", stackPosition: 0 });
    mocks.rows = [stacked];
    mocks.pathname = videoRouteHref(tupleOf(stacked));
    mocks.stacks.mockReturnValue({ sss55555555: [["x"], ["y"]] });
    const view = mount(<VideoWatchRoute />);
    expect(mocks.stacks).toHaveBeenCalledWith(["sss55555555"]);
    expect(JSON.parse(byId("watch")!.dataset.stack!)).toEqual([["x"], ["y"]]);

    mocks.stacks.mockReturnValue(null);
    view.rerender(<VideoWatchRoute />);
    expect(JSON.parse(byId("watch")!.dataset.stack!)).toEqual([]);
  });

  it("does not look up a stack for a video that is not stacked", () => {
    mocks.rows = [a];
    mocks.pathname = videoRouteHref(tupleOf(a));
    mount(<VideoWatchRoute />);
    expect(mocks.stacks).not.toHaveBeenCalled();
    expect(JSON.parse(byId("watch")!.dataset.stack!)).toEqual([]);
  });

  it("ignores a library response that arrives after unmount", async () => {
    let finish!: () => void;
    mocks.refresh.mockReturnValue(new Promise<void>((r) => (finish = r)));
    const view = mount(<VideoWatchRoute />);
    view.unmount();
    mocks.rows = [a];
    finish();
    await flush();
    expect(document.body.textContent).toBe("");
  });
});

describe("VideoMiniRoute", () => {
  const a = row("aaa11111111");

  it("shows a loading message while the library is fetched, then the video found by id", async () => {
    mocks.params = { id: "aaa11111111" };
    mocks.refresh.mockImplementation(async () => {
      mocks.rows = [row("zzz99999999"), a];
    });
    mount(<VideoMiniRoute />);
    expect(text()).toContain("Loading video…");
    await flush();
    expect(byId("mini")!.dataset.video).toBe("aaa11111111");
  });

  it("starts at the time in ?t=, and at 0 for a missing or malformed one", () => {
    mocks.rows = [a];
    mocks.params = { id: "aaa11111111" };
    window.history.replaceState({}, "", "/?t=95");
    mount(<VideoMiniRoute />);
    expect(byId("mini")!.dataset.start).toBe("95");
    cleanup();
    window.history.replaceState({}, "", "/?t=1m30s");
    mount(<VideoMiniRoute />);
    expect(byId("mini")!.dataset.start).toBe("0");
    cleanup();
    window.history.replaceState({}, "", "/");
    mount(<VideoMiniRoute />);
    expect(byId("mini")!.dataset.start).toBe("0");
  });

  it("says so when the id is not in the library", () => {
    mocks.rows = [a];
    mocks.params = { id: "missing" };
    mount(<VideoMiniRoute />);
    expect(text()).toContain("Video not found.");
  });

  it("says so when there is no id at all", () => {
    mocks.rows = [a];
    mount(<VideoMiniRoute />);
    expect(text()).toContain("Video not found.");
  });

  it("does not refetch a cached library", () => {
    mocks.rows = [a];
    mocks.params = { id: "aaa11111111" };
    mount(<VideoMiniRoute />);
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it("ignores a library response that arrives after unmount", async () => {
    let finish!: () => void;
    mocks.refresh.mockReturnValue(new Promise<void>((r) => (finish = r)));
    mocks.params = { id: "aaa11111111" };
    mount(<VideoMiniRoute />).unmount();
    mocks.rows = [a];
    finish();
    await flush();
    expect(document.body.textContent).toBe("");
  });
});
