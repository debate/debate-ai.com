// @vitest-environment jsdom
/**
 * @fileoverview The Live flow rewatch tab: loads a stored chart and reveals
 * arguments as the video time reaches each speech.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { WatchLiveFlowPanel } from "../src/components/videos/watch/WatchLiveFlowPanel";
import { WatchSidePanel } from "../src/components/videos/watch/WatchSidePanel";
import { saveFlowChart } from "../src/state/flowChartStore";
import type { DebateFlowChart } from "../src/lib/debate-flow-chart";
import type { RoundSpeech } from "../src/lib/round-speeches";
import type { VideoDocument } from "../src/lib/video-documents";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const speeches: RoundSpeech[] = [
  {
    key: "1AC#1",
    label: "1AC",
    heading: "1AC",
    side: "aff",
    isSpeech: true,
    startSeconds: 0,
    endSeconds: 60,
    parts: { transcript: "Aff case." },
  },
  {
    key: "2AC#1",
    label: "2AC",
    heading: "2AC",
    side: "aff",
    isSpeech: true,
    startSeconds: 120,
    endSeconds: 240,
    parts: { transcript: "Addon." },
  },
];

const chart: DebateFlowChart = {
  summary: "Addon carried.",
  nodes: [
    { id: "a1", side: "aff", label: "Adv 1", explanation: "Jobs.", speech: "1AC" },
    { id: "a2", side: "aff", label: "2AC addon", explanation: "Solvency.", speech: "2AC" },
  ],
  links: [],
};

describe("WatchLiveFlowPanel", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    window.localStorage.clear();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => {})));
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });

  it("reveals the 2AC addon once the video reaches that speech", () => {
    saveFlowChart("vid-live", chart);
    act(() => {
      root.render(
        createElement(WatchLiveFlowPanel, {
          videoId: "vid-live",
          speeches,
          currentTime: 40,
        }),
      );
    });
    expect(container.textContent).toContain("Adv 1");
    expect(container.textContent).not.toContain("2AC addon");
    expect(container.textContent).toMatch(/1 of 2 arguments/);

    act(() => {
      root.render(
        createElement(WatchLiveFlowPanel, {
          videoId: "vid-live",
          speeches,
          currentTime: 180,
        }),
      );
    });
    expect(container.textContent).toContain("2AC addon");
    expect(container.textContent).toMatch(/2 of 2 arguments/);
  });
});

describe("WatchSidePanel Live flow tab", () => {
  let container: HTMLDivElement;
  let root: Root;

  const summary: VideoDocument = {
    videoId: "vid1",
    kind: "summary",
    body: "## 1AC\n\nCase.\n\n## 2AC\n\nAddon.",
    author: "ai",
  };

  beforeEach(() => {
    window.localStorage.clear();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => {})));
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });

  it("offers Live flow among the rewatch tabs and opens the synced panel", () => {
    saveFlowChart("vid1", chart);
    act(() => {
      root.render(
        createElement(WatchSidePanel, {
          sentences: [],
          captionsLoading: false,
          documents: [summary],
          videoId: "vid1",
          currentTime: 180,
          onSeek: () => {},
        }),
      );
    });
    const outer = Array.from(container.querySelectorAll('[aria-label="Beside this video"] [role="tab"]')).map(
      (tab) => tab.textContent,
    );
    expect(outer).toEqual(["By speech2 speeches", "Live flow", "Summary"]);

    const liveTab = Array.from(container.querySelectorAll('[aria-label="Beside this video"] [role="tab"]')).find(
      (tab) => tab.textContent === "Live flow",
    ) as HTMLButtonElement;
    act(() => liveTab.click());
    expect(container.querySelector('[data-testid="live-flow-panel"]')).toBeTruthy();
    expect(container.textContent).toContain("2AC addon");
  });
});
