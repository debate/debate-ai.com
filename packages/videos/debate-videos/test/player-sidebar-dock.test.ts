/** @vitest-environment jsdom */
/**
 * @fileoverview The sidebar dock mount for the persistent video player:
 * default docked preference, finding the mount, and when it counts as usable.
 */

import { afterEach, describe, expect, it } from "vite-plus/test";

import {
  PERSISTENT_VIDEO_PLAYER_DOCK_ID,
  PLAYER_DOCKED_KEY,
  findPlayerSidebarDock,
  isPlayerSidebarDockAvailable,
  readPlayerDocked,
  writePlayerDocked,
} from "../src/components/videos/player/player-sidebar-dock";

afterEach(() => {
  localStorage.clear();
  document.body.innerHTML = "";
});

describe("player dock preference", () => {
  it("defaults to docked in the sidebar", () => {
    expect(readPlayerDocked()).toBe(true);
  });

  it("remembers a pop-out, and clearing restores the default", () => {
    writePlayerDocked(false);
    expect(localStorage.getItem(PLAYER_DOCKED_KEY)).toBe("0");
    expect(readPlayerDocked()).toBe(false);

    writePlayerDocked(true);
    expect(localStorage.getItem(PLAYER_DOCKED_KEY)).toBeNull();
    expect(readPlayerDocked()).toBe(true);
  });
});

describe("findPlayerSidebarDock / isPlayerSidebarDockAvailable", () => {
  function mountDock(opts: { collapsed?: boolean; visible?: boolean } = {}) {
    const aside = document.createElement("aside");
    if (opts.collapsed) aside.setAttribute("data-collapsed", "");
    const dock = document.createElement("div");
    dock.id = PERSISTENT_VIDEO_PLAYER_DOCK_ID;
    aside.append(dock);
    document.body.append(aside);
    // jsdom reports empty client rects unless we stub them; a collapsed or
    // hidden dock must look unavailable the same way a real layout would.
    const visible = opts.visible !== false && !opts.collapsed;
    dock.getClientRects = () =>
      visible
        ? ([
            { top: 0, left: 0, bottom: 100, right: 280, width: 280, height: 100 },
          ] as unknown as DOMRectList)
        : ([] as unknown as DOMRectList);
    return dock;
  }

  it("finds the dock mount by id", () => {
    expect(findPlayerSidebarDock()).toBeNull();
    const dock = mountDock();
    expect(findPlayerSidebarDock()).toBe(dock);
  });

  it("is available only when the aside is shown and laid out", () => {
    const dock = mountDock();
    expect(isPlayerSidebarDockAvailable(dock)).toBe(true);

    mountDock({ collapsed: true });
    // The first dock is still the query result; collapse the live one.
    document.body.innerHTML = "";
    const collapsed = mountDock({ collapsed: true });
    expect(isPlayerSidebarDockAvailable(collapsed)).toBe(false);

    document.body.innerHTML = "";
    const hidden = mountDock({ visible: false });
    expect(isPlayerSidebarDockAvailable(hidden)).toBe(false);
  });
});
