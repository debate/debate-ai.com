// @vitest-environment jsdom
/**
 * @fileoverview `FlowAnnotationsPanel` and its density scrubber beyond the
 * basic drop/jump/clear test: the live-position clock and mode toggle,
 * annotation creation failing on a negative player position, the four list
 * filters with "Clear filters", the per-flow download, jumping within the
 * already-loaded recording (and from the density bars), a recording-less
 * annotation, and cross-tab refresh.
 */
import { createElement } from "react";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { sendYouTubeCommand, useVideoPlayerStore } from "@debate-ai/videos";
import { FlowAnnotationsPanel } from "../src/panels/FlowAnnotationsPanel";
import { listFlowAnnotations, saveFlowAnnotation } from "../src/state/flowAnnotations";
import type { FlowAnnotation } from "@debate-ai/round/src/flow/flow-annotations";
import { captureDownloads } from "./helpers/dom";
import {
  bodyText,
  button,
  change,
  cleanup,
  click,
  flush,
  installDomShims,
  mount,
  selectOption,
  type Mounted,
} from "./helpers/panel-dom";

vi.mock("@debate-ai/videos", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  sendYouTubeCommand: vi.fn(),
}));

installDomShims();

let view: Mounted;
const root = () => view.container;
const field = (id: string) => root().querySelector(`#${id}`) as HTMLInputElement;

function setPlayer(state: Partial<ReturnType<typeof useVideoPlayerStore.getState>>) {
  act(() => useVideoPlayerStore.setState(state));
}

function annotation(id: string, overrides: Partial<FlowAnnotation> = {}): FlowAnnotation {
  return {
    id,
    flowId: 1,
    boxPath: [0],
    speechId: "1AC",
    timestampMs: 10_000,
    createdAt: 1,
    ...overrides,
  };
}

async function render() {
  view = mount(createElement(FlowAnnotationsPanel));
  await flush();
}

async function pick(id: string, label: string) {
  selectOption(root().querySelector(`#${id}`)!, label);
  await flush();
}

beforeEach(() => {
  localStorage.clear();
  vi.mocked(sendYouTubeCommand).mockClear();
  useVideoPlayerStore.setState({
    activeVideoId: null,
    activeVideoTitle: null,
    isPlaying: false,
    getCurrentTimeRef: () => 95,
  } as never);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("FlowAnnotationsPanel live position", () => {
  it("ticks the now-playing clock while a video plays and stops when paused", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    setPlayer({ activeVideoId: "vid1", activeVideoTitle: null, isPlaying: true });
    await render();
    expect(bodyText()).toContain("Now playing: vid1");
    expect(bodyText()).toContain("0:00");

    await act(async () => {
      vi.advanceTimersByTime(300);
    });
    expect(bodyText()).toContain("1:35");

    setPlayer({ getCurrentTimeRef: () => 200, isPlaying: false });
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(bodyText()).toContain("1:35");
  });

  it("reads 0:00 when the player has no clock", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    setPlayer({ activeVideoId: "vid1", isPlaying: true, getCurrentTimeRef: null });
    await render();
    await act(async () => {
      vi.advanceTimersByTime(300);
    });
    expect(bodyText()).toContain("0:00");

    change(field("annotation-flow-id"), "1");
    change(field("annotation-speech-id"), "1AC");
    change(field("annotation-box-path"), "0");
    click(button("Drop annotation", root()));
    await flush();
    expect(listFlowAnnotations()[0]).toMatchObject({ timestampMs: 0, videoId: "vid1" });
  });

  it("switches back to the live position after choosing a manual timestamp", async () => {
    setPlayer({ activeVideoId: "vid1", activeVideoTitle: "Finals" });
    await render();
    click(button("Manual", root()));
    await flush();
    expect(field("annotation-manual-timestamp")).toBeTruthy();
    click(button("Current position", root()));
    await flush();
    expect(root().querySelector("#annotation-manual-timestamp")).toBeNull();

    change(field("annotation-flow-id"), "2");
    change(field("annotation-speech-id"), "2NC");
    change(field("annotation-box-path"), "1, 0");
    click(button("Drop annotation", root()));
    await flush();
    expect(listFlowAnnotations()[0]).toMatchObject({
      flowId: 2,
      boxPath: [1, 0],
      timestampMs: 95_000,
      videoId: "vid1",
      videoTitle: "Finals",
    });
  });

  it("explains a failed save instead of dropping the annotation", async () => {
    setPlayer({ activeVideoId: "vid1", getCurrentTimeRef: () => -5 });
    await render();
    change(field("annotation-flow-id"), "1");
    change(field("annotation-speech-id"), "1AC");
    change(field("annotation-box-path"), "0");
    click(button("Drop annotation", root()));
    await flush();
    expect(bodyText()).toContain("timestampMs must be >= 0");
    expect(listFlowAnnotations()).toEqual([]);
  });
});

describe("FlowAnnotationsPanel filters and export", () => {
  beforeEach(() => {
    saveFlowAnnotation(
      annotation("a1", { flowId: 1, speechId: "1AC", speaker: "Jordan", tag: "solvency", note: "first note", timestampMs: 5_000 }),
    );
    saveFlowAnnotation(
      annotation("a2", { flowId: 1, speechId: "1NC", speaker: "Riley", tag: "link", note: "second note", timestampMs: 65_000 }),
    );
    saveFlowAnnotation(
      annotation("a3", { flowId: 2, speechId: "1AC", speaker: "Jordan", note: "third note", timestampMs: 9_000 }),
    );
  });

  it("narrows by speech, speaker and tag, and clears every filter at once", async () => {
    await render();
    expect(bodyText()).toContain("first note");
    expect(bodyText()).toContain("second note");
    expect(bodyText()).toContain("third note");
    expect(bodyText()).not.toContain("Clear filters");

    await pick("annotation-filter-speech", "1NC");
    expect(bodyText()).toContain("second note");
    expect(bodyText()).not.toContain("first note");
    await pick("annotation-filter-speech", "Any speech");

    await pick("annotation-filter-speaker", "Jordan");
    expect(bodyText()).toContain("first note");
    expect(bodyText()).toContain("third note");
    expect(bodyText()).not.toContain("second note");

    await pick("annotation-filter-tag", "solvency");
    expect(bodyText()).toContain("first note");
    expect(bodyText()).not.toContain("third note");

    await pick("annotation-filter-tag", "Any tag");
    expect(bodyText()).toContain("third note");

    await pick("annotation-filter-tag", "link");
    expect(bodyText()).toContain("No annotations match the current filter.");

    await pick("annotation-filter-speaker", "Any speaker");
    expect(bodyText()).toContain("second note");
    expect(bodyText()).not.toContain("first note");

    click(button("Clear filters", root()));
    await flush();
    expect(bodyText()).toContain("first note");
    expect(bodyText()).toContain("third note");
    expect(bodyText()).not.toContain("Clear filters");
  });

  it("filters to one flow, then downloads just that flow's annotations", async () => {
    await render();
    expect(bodyText()).not.toContain("Download annotations");
    await pick("annotation-filter-flow", "Flow 1");
    expect(bodyText()).not.toContain("third note");
    expect(bodyText()).toContain("Annotation density");

    const downloads = captureDownloads();
    click(button("Download annotations", root()));
    expect(downloads).toHaveLength(1);
    expect(downloads[0]).toContain("1");

    await pick("annotation-filter-flow", "Any flow");
    expect(bodyText()).toContain("third note");
    expect(bodyText()).not.toContain("Annotation density");
  });

  it("disables Jump to for an annotation with no recording attached", async () => {
    await render();
    const jump = button("Jump to", root());
    expect(jump.disabled).toBe(true);
    expect(jump.title).toBe("This annotation has no recording attached");
  });

  it("shows each annotation's speaker, tag and box path only when set", async () => {
    await render();
    const badges = Array.from(root().querySelectorAll("div.rounded-md.border")).map((el) => el.textContent ?? "");
    const first = badges.find((t) => t.includes("first note"))!;
    expect(first).toContain("Jordan");
    expect(first).toContain("solvency");
    expect(first).toContain("box [0]");
    const third = badges.find((t) => t.includes("third note"))!;
    expect(third).not.toContain("solvency");
  });

  it("refreshes when another tab changes annotations, ignoring unrelated keys", async () => {
    await render();
    localStorage.clear();
    await act(async () => {
      window.dispatchEvent(new StorageEvent("storage", { key: "unrelated" }));
    });
    expect(bodyText()).toContain("first note");
    await act(async () => {
      window.dispatchEvent(new StorageEvent("storage", { key: "flowAnnotations" }));
    });
    expect(bodyText()).toContain("No flow annotations yet.");
  });
});

describe("FlowAnnotationsPanel jumping in the loaded recording", () => {
  beforeEach(() => {
    saveFlowAnnotation(annotation("v1", { videoId: "vid1", videoTitle: "Finals", timestampMs: 30_000, note: "early" }));
    saveFlowAnnotation(annotation("v2", { videoId: "vid1", videoTitle: "Finals", timestampMs: 90_000, note: "late" }));
  });

  it("seeks and plays when the recording is already loaded", async () => {
    const setIsPlaying = vi.fn();
    setPlayer({ activeVideoId: "vid1", activeVideoTitle: "Finals", setIsPlaying } as never);
    await render();
    const jump = button("Jump to", root());
    expect(jump.title).toBe("");
    click(jump);
    expect(sendYouTubeCommand).toHaveBeenCalledWith("seekTo", [30, true]);
    expect(sendYouTubeCommand).toHaveBeenCalledWith("playVideo");
    expect(setIsPlaying).toHaveBeenCalledWith(true);
  });

  it("jumps to the earliest annotation in a density bar, and ignores empty bars", async () => {
    setPlayer({ activeVideoId: "vid1", activeVideoTitle: "Finals" });
    await render();
    await pick("annotation-filter-flow", "Flow 1");
    const bars = Array.from(
      root().querySelectorAll<HTMLButtonElement>('[aria-label^="Annotation density"] button'),
    );
    expect(bars.length).toBeGreaterThan(1);
    const filled = bars.filter((bar) => !bar.disabled);
    const empty = bars.filter((bar) => bar.disabled);
    expect(filled.length).toBeGreaterThan(0);
    expect(filled[0].getAttribute("aria-label")).toMatch(/^1 annotation between/);
    expect(empty[0]?.getAttribute("aria-label")).toMatch(/^No annotations between/);

    click(filled[0]);
    expect(sendYouTubeCommand).toHaveBeenCalledWith("seekTo", [30, true]);
    if (empty[0]) {
      vi.mocked(sendYouTubeCommand).mockClear();
      click(empty[0]);
      expect(sendYouTubeCommand).not.toHaveBeenCalled();
    }
  });
});
