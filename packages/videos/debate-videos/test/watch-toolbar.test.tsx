// @vitest-environment jsdom
/**
 * @fileoverview The watch page's control strip.
 *
 * Play/queue stay aligned with the floating popout player. Open destinations
 * (YouTube, popout, PiP, fullscreen, mini player) live under one Open menu on
 * the watch page only. Playlist / queue / autoplay share one dropdown.
 */

import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { act } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { PlayerControls } from "../src/components/videos/player/PlayerControls";
import { WatchToolbar } from "../src/components/videos/watch/WatchToolbar";
import type { QueueItem } from "../src/state/videoPlayerStore";

const noop = () => {};

/** Accessible names of every control in a rendered toolbar, in order. */
function labels(markup: string): string[] {
  return Array.from(markup.matchAll(/aria-label="([^"]+)"/g)).map((match) => match[1]);
}

function renderWatchToolbar(overrides: Record<string, unknown> = {}) {
  return renderToStaticMarkup(
    createElement(WatchToolbar, {
      queue: [] as QueueItem[],
      isPipSupported: true,
      isPipActive: false,
      isFullscreen: false,
      isLinkCopied: false,
      canCopyLink: true,
      copyFormat: "url",
      youtubeUrl: "https://www.youtube.com/watch?v=OXdffJy8HIs",
      onPlayNext: noop,
      onTogglePip: noop,
      onToggleFullscreen: noop,
      onCopyLink: noop,
      onCopyFormatChange: noop,
      onPopOut: noop,
      ...overrides,
    } as never),
  );
}

function renderPlayerControls(overrides: Record<string, unknown> = {}) {
  return renderToStaticMarkup(
    createElement(PlayerControls, {
      isPlaying: false,
      isMinimized: false,
      queue: [] as QueueItem[],
      isPipSupported: true,
      isPipActive: false,
      isSubtitlesOpen: false,
      showSubtitles: true,
      onPlayPause: noop,
      onPlayNext: noop,
      onToggleMinimize: noop,
      onTogglePip: noop,
      onToggleSubtitles: noop,
      onClose: noop,
      ...overrides,
    } as never),
  );
}

let liveRoot: Root | null = null;
let liveHost: HTMLDivElement | null = null;

async function mountWatchToolbar(overrides: Record<string, unknown> = {}) {
  liveHost = document.createElement("div");
  document.body.appendChild(liveHost);
  liveRoot = createRoot(liveHost);
  await act(async () => {
    liveRoot!.render(
      createElement(WatchToolbar, {
        queue: [] as QueueItem[],
        isPipSupported: true,
        isPipActive: false,
        isFullscreen: false,
        isLinkCopied: false,
        canCopyLink: true,
        copyFormat: "url",
        youtubeUrl: "https://www.youtube.com/watch?v=OXdffJy8HIs",
        onPlayNext: noop,
        onTogglePip: noop,
        onToggleFullscreen: noop,
        onCopyLink: noop,
        onCopyFormatChange: noop,
        onPopOut: noop,
        ...overrides,
      } as never),
    );
  });
  return liveHost;
}

afterEach(async () => {
  await act(async () => liveRoot?.unmount());
  liveHost?.remove();
  liveRoot = null;
  liveHost = null;
});

describe("WatchToolbar", () => {
  it("omits play/pause and close from the watch strip; Open destinations stay", () => {
    const watch = labels(renderWatchToolbar());
    const popout = labels(renderPlayerControls());

    expect(watch).not.toContain("Play video");
    expect(watch).not.toContain("Pause video");
    // Close stays on the floating popout only; the watch page uses the back arrow.
    expect(popout).toContain("Play video");
    expect(popout).toContain("Close video");
    expect(watch).not.toContain("Close video");
    expect(watch).toContain("Copy link to this video");
    expect(watch).toContain("Open");
    expect(watch).not.toContain("Watch on YouTube");
    expect(watch).not.toContain("Fullscreen");
    expect(watch).not.toContain("Pop out picture-in-picture");
    expect(watch).not.toContain("Minimize to the popout player");
    expect(popout).toContain("Pop out picture-in-picture");
    expect(popout).not.toContain("Fullscreen");
  });

  it("opens a menu of YouTube, popout, PiP, fullscreen, then mini player", async () => {
    const onPopOut = vi.fn();
    const onTogglePip = vi.fn();
    const onToggleFullscreen = vi.fn();
    const onOpenMiniWindow = vi.fn();
    const host = await mountWatchToolbar({
      onPopOut,
      onTogglePip,
      onToggleFullscreen,
      onOpenMiniWindow,
    });

    await act(async () => {
      host.querySelector<HTMLButtonElement>('[aria-label="Open"]')!.click();
    });

    const menu = host.querySelector('[role="menu"][aria-label="Open video"]');
    expect(menu).not.toBeNull();
    // End-aligned so a top-right toolbar trigger does not clip labels past the viewport.
    expect(menu!.className).toContain("right-0");
    expect(menu!.className).not.toContain("left-0");
    const items = Array.from(menu!.querySelectorAll('[role="menuitem"]')).map(
      (item) => item.getAttribute("aria-label") ?? item.textContent?.trim(),
    );
    expect(items).toEqual([
      "Open in YouTube",
      "Open in popout",
      "Picture-in-picture",
      "Fullscreen",
      "Pop out mini player",
    ]);

    await act(async () => {
      host.querySelector<HTMLButtonElement>('[aria-label="Open in popout"]')!.click();
    });
    expect(onPopOut).toHaveBeenCalledOnce();

    await act(async () => {
      host.querySelector<HTMLButtonElement>('[aria-label="Open"]')!.click();
    });
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[aria-label="Picture-in-picture"]')!.click();
    });
    expect(onTogglePip).toHaveBeenCalledOnce();

    await act(async () => {
      host.querySelector<HTMLButtonElement>('[aria-label="Open"]')!.click();
    });
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[aria-label="Fullscreen"]')!.click();
    });
    expect(onToggleFullscreen).toHaveBeenCalledOnce();

    await act(async () => {
      host.querySelector<HTMLButtonElement>('[aria-label="Open"]')!.click();
    });
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[aria-label="Pop out mini player"]')!.click();
    });
    expect(onOpenMiniWindow).toHaveBeenCalledOnce();
  });

  it("marks the Open trigger pressed when PiP or fullscreen is on", async () => {
    const host = await mountWatchToolbar({ isPipActive: true, isFullscreen: true });
    expect(host.querySelector('[aria-label="Open"]')?.getAttribute("aria-pressed")).toBe("true");

    await act(async () => {
      host.querySelector<HTMLButtonElement>('[aria-label="Open"]')!.click();
    });
    expect(host.querySelector('[aria-label="Exit picture-in-picture"]')).not.toBeNull();
    expect(host.querySelector('[aria-label="Exit fullscreen"]')).not.toBeNull();
  });

  it("leads with an icon-only back arrow to the library", () => {
    const markup = renderWatchToolbar({ backHref: "/videos" });
    expect(labels(markup)[0]).toBe("Video library");
    expect(labels(markup)).not.toContain("Play video");
    expect(markup).toContain('href="/videos"');
    expect(labels(renderWatchToolbar())).not.toContain("Video library");
  });

  it("does not offer a hide/show transcript control", () => {
    const names = labels(renderWatchToolbar());
    expect(names).not.toContain("Hide transcript");
    expect(names).not.toContain("Show transcript");
  });

  it("shows the queue control, with its length, only when something is queued", () => {
    expect(labels(renderWatchToolbar())).not.toContain("Play next in queue");

    const queued = renderWatchToolbar({
      queue: [
        { videoId: "a", title: "Round 4" },
        { videoId: "b", title: "Round 5" },
      ],
    });
    expect(labels(queued)).toContain("Play next in queue");
    expect(queued).toContain(">2<");
  });

  it("has no standalone star, queue, autoplay, or follow button: those live in the add to playlist dropdown", () => {
    const markup = renderWatchToolbar({ playlistControl: createElement("button", { "aria-label": "Add to playlist" }) });
    expect(markup).not.toContain("My Favorites");
    expect(labels(markup)).toContain("Add to playlist");
    expect(labels(markup)).not.toContain("Add to queue");
    expect(labels(markup)).not.toContain("In queue");
    expect(labels(markup)).not.toContain("Autoplay on");
    expect(labels(markup)).not.toContain("Autoplay off");
    expect(markup).not.toContain('data-testid="follow-channel"');
  });

  it("offers a scales Reveal decision button only when the page gives it a handler", () => {
    expect(labels(renderWatchToolbar())).not.toContain("Reveal decision");
    const markup = renderWatchToolbar({ onRevealDecision: noop });
    expect(labels(markup)).toContain("Reveal decision");
    expect(markup).toContain("lucide-scale");
    expect(markup).not.toContain('aria-label="Reveal decision" aria-pressed');
    expect(renderWatchToolbar({ onRevealDecision: noop, isDecisionRevealed: true })).toContain(
      'aria-label="Reveal decision" aria-pressed="true"',
    );
  });

  it("drops the permalink control when the browser exposes no clipboard", () => {
    expect(labels(renderWatchToolbar({ canCopyLink: false }))).not.toContain(
      "Copy link to this video",
    );
  });

  it("exposes the copy-format menu that can open embed HTML", () => {
    expect(labels(renderWatchToolbar({ onOpenEmbedCode: noop }))).toContain("Choose what to copy");
    expect(labels(renderWatchToolbar())).toContain("Choose what to copy");
  });

  it("end-aligns the copy-format menu so it stays inside the viewport", async () => {
    const host = await mountWatchToolbar({ onOpenEmbedCode: noop });
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[aria-label="Choose what to copy"]')!.click();
    });
    const menu = host.querySelector('[role="menu"][aria-label="What to copy"]');
    expect(menu).not.toBeNull();
    expect(menu!.className).toContain("right-0");
    expect(menu!.className).not.toContain("left-0");
  });

  it("has no vertical separators between the control buttons", () => {
    const markup = renderWatchToolbar({
      playlistControl: createElement("button", { "aria-label": "Add to playlist" }),
    });
    expect(markup).not.toContain("w-px bg-border");
  });
});

describe("PlayerControls", () => {
  it("keeps the popout player's own controls", () => {
    const popout = labels(renderPlayerControls());
    expect(popout).toContain("Minimize player");
    expect(popout).toContain("Show subtitles");
    expect(labels(renderPlayerControls({ showSubtitles: false }))).not.toContain("Show subtitles");
    expect(labels(renderPlayerControls({ isPipSupported: false }))).not.toContain(
      "Pop out picture-in-picture",
    );
  });

  it("offers pop-out when docked in the sidebar, and dock-back when floating", () => {
    expect(labels(renderPlayerControls({ isDocked: true, onToggleDock: noop }))).toContain(
      "Pop out of sidebar",
    );
    expect(
      labels(renderPlayerControls({ isDocked: false, canDock: true, onToggleDock: noop })),
    ).toContain("Dock in sidebar");
    expect(
      labels(renderPlayerControls({ isDocked: false, canDock: false, onToggleDock: noop })),
    ).not.toContain("Dock in sidebar");
  });
});
