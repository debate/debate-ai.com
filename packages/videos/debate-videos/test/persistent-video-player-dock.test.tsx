/** @vitest-environment jsdom */
/**
 * @fileoverview Sidebar-docked default for the persistent player: it mounts
 * in the sidebar dock, pops out via the control or a title-bar drag, and can
 * dock back. Falls back to floating when no dock is available.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createElement } from "react";

import { click, flush, mount, type Mounted } from "./helpers/mount";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock("../src/components/videos/player/useDocumentPictureInPicture", () => ({
  useDocumentPictureInPicture: () => ({
    isSupported: false,
    isActive: false,
    pipWindow: null,
    toggle: vi.fn(),
    exit: vi.fn(),
  }),
}));

vi.mock("../src/components/videos/transcript/useTranscript", () => ({
  useTranscript: () => ({ snippets: null }),
}));

vi.mock("../src/ui/primitives/tooltip", () => ({
  TooltipProvider: ({ children }: { children: unknown }) => <>{children as never}</>,
  Tooltip: ({ children }: { children: unknown }) => <>{children as never}</>,
  TooltipTrigger: ({ children }: { children: unknown }) => <>{children as never}</>,
  TooltipContent: () => null,
}));

// Avoid pulling `@debate-ai/rankings` (and its sync-data JSON) into this suite.
vi.mock("../src/components/videos/player/PlayerTitleBar", () => ({
  PlayerTitleBar: ({ activeVideoTitle }: { activeVideoTitle: string | null }) => (
    <span>{activeVideoTitle ?? "Playing video"}</span>
  ),
}));

const { PersistentVideoPlayer } = await import("../src/components/videos/player/PersistentVideoPlayer");
const { useVideoPlayerStore } = await import("../src/state/videoPlayerStore");
const {
  PERSISTENT_VIDEO_PLAYER_DOCK_ID,
  PLAYER_DOCKED_KEY,
  readPlayerDocked,
} = await import("../src/components/videos/player/player-sidebar-dock");

let mounted: Mounted | undefined;
let dock: HTMLDivElement;

function makeDockVisible(el: HTMLElement) {
  el.getClientRects = () =>
    [{ top: 400, left: 0, bottom: 600, right: 280, width: 280, height: 200 }] as unknown as DOMRectList;
}

beforeEach(() => {
  localStorage.clear();
  useVideoPlayerStore.setState({
    activeVideoId: "vid1",
    activeVideoTitle: "Dock Round",
    activeVideoMeta: { style: 3, year: 2025 },
    isMinimized: false,
    isPlaying: true,
    autoplay: true,
    playbackRate: 1,
    queue: [],
    startTime: 0,
    theaterVideoId: null,
    popoutNext: null,
    watchPage: null,
  });

  const aside = document.createElement("aside");
  dock = document.createElement("div");
  dock.id = PERSISTENT_VIDEO_PLAYER_DOCK_ID;
  makeDockVisible(dock);
  aside.append(dock);
  document.body.append(aside);
});

afterEach(async () => {
  await mounted?.unmount();
  mounted = undefined;
  document.body.innerHTML = "";
  localStorage.clear();
});

async function renderPlayer() {
  mounted = await mount(createElement(PersistentVideoPlayer));
  // Dock availability syncs in an effect + MutationObserver; flush once more.
  await flush();
  return mounted;
}

describe("PersistentVideoPlayer sidebar dock", () => {
  it("opens docked in the sidebar mount by default", async () => {
    await renderPlayer();
    const player = dock.querySelector("[data-player-docked]");
    expect(player).toBeTruthy();
    expect(dock.querySelector('button[aria-label="Pop out of sidebar"]')).toBeTruthy();
    expect(document.body.querySelector(":scope > [data-player-docked]")).toBeNull();
  });

  it("pops out into free-draggable mode from the control", async () => {
    await renderPlayer();
    await click(dock.querySelector('button[aria-label="Pop out of sidebar"]')!);
    await flush();

    expect(dock.querySelector("[data-player-docked]")).toBeNull();
    expect(document.body.querySelector('button[aria-label="Dock in sidebar"]')).toBeTruthy();
    expect(readPlayerDocked()).toBe(false);
    expect(localStorage.getItem(PLAYER_DOCKED_KEY)).toBe("0");
  });

  it("pops out when the title-bar handle is dragged", async () => {
    await renderPlayer();
    const handle = dock.querySelector("[data-player-docked] > div") as HTMLElement;
    // Geometry the drag hook reads when undocking.
    handle.getBoundingClientRect = () =>
      ({ left: 10, top: 400, width: 260, height: 40, right: 270, bottom: 440 }) as DOMRect;
    Object.defineProperty(handle.parentElement, "offsetWidth", { configurable: true, value: 280 });
    Object.defineProperty(handle.parentElement, "offsetHeight", { configurable: true, value: 200 });
    handle.parentElement!.getBoundingClientRect = () =>
      ({ left: 10, top: 400, width: 280, height: 200, right: 290, bottom: 600 }) as DOMRect;

    await flush(() => {
      handle.dispatchEvent(
        new MouseEvent("mousedown", { clientX: 40, clientY: 410, bubbles: true, cancelable: true }),
      );
    });
    await flush();

    expect(dock.querySelector("[data-player-docked]")).toBeNull();
    expect(readPlayerDocked()).toBe(false);
    expect(document.body.querySelector('button[aria-label="Dock in sidebar"]')).toBeTruthy();
  });

  it("docks back into the sidebar from free-draggable mode", async () => {
    localStorage.setItem(PLAYER_DOCKED_KEY, "0");
    await renderPlayer();
    expect(document.body.querySelector('button[aria-label="Dock in sidebar"]')).toBeTruthy();

    await click(document.body.querySelector('button[aria-label="Dock in sidebar"]')!);
    await flush();

    expect(dock.querySelector("[data-player-docked]")).toBeTruthy();
    expect(readPlayerDocked()).toBe(true);
  });

  it("floats over the page when no sidebar dock is available", async () => {
    document.body.innerHTML = "";
    await renderPlayer();
    await flush();

    const floating = document.body.querySelector(".fixed");
    expect(floating).toBeTruthy();
    expect(floating?.hasAttribute("data-player-docked")).toBe(false);
    expect(document.body.querySelector('button[aria-label="Pop out of sidebar"]')).toBeNull();
    expect(document.body.querySelector('button[aria-label="Dock in sidebar"]')).toBeNull();
  });
});
