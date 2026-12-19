// @vitest-environment jsdom
/**
 * @fileoverview The "add to playlist" control is a dropdown (not a dialog):
 * Favorites is the first, default row with a star that fills while the video
 * is in it; ticking it writes the very same favorites list as before
 * (existing data untouched); and the trigger shows whether the video is in
 * any playlist, Favorites included. When queue props are wired, Add to queue
 * leads the menu.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import {
  AddToPlaylistButton,
  AUTOPLAY_NEXT_LABEL,
  addToPlaylistLabel,
} from "../src/components/videos/playlists/AddToPlaylistButton";
import {
  FAVORITES_PLAYLIST_ID,
  createVideoPlaylist,
  listUserPlaylists,
  setVideoInPlaylist,
} from "../src/state/videoPlaylists";
import { listFollowedChannels } from "../src/state/videoFollowedChannels";
import { VIDEO_FAVORITES_KEY, listVideoFavorites } from "../src/state/videoLibrary";
import { useVideoPlayerStore } from "../src/state/videoPlayerStore";
import { resetSignInPrompts, subscribeToSignInPrompts } from "@debate-ai/research-evidence/src/account-sync/sign-in-prompt";
import { setToolRecordSyncEnabled } from "@debate-ai/research-evidence/src/account-sync/tool-record-mirror";
import { click, flush, mount, type Mounted } from "./helpers/mount";

let mounted: Mounted | null = null;

beforeEach(() => {
  localStorage.clear();
  useVideoPlayerStore.setState({ autoplay: true, queue: [] });
  vi.stubGlobal("fetch", async () => new Response("{}", { status: 200 }));
  resetSignInPrompts();
  subscribeToSignInPrompts(() => {});
});

afterEach(async () => {
  await mounted?.unmount();
  mounted = null;
  document.body.innerHTML = "";
  setToolRecordSyncEnabled(false);
  resetSignInPrompts();
  vi.unstubAllGlobals();
});

function renderButton(
  videoId = "vid1",
  queue?: { isInQueue: boolean; onAddToQueue: () => void },
  channelName?: string,
  menuAlign?: "start" | "end",
  nav?: {
    nextVideo?: { onSelect: () => void; disabled?: boolean };
    previousVideo?: { onSelect: () => void; disabled?: boolean };
  },
) {
  return (
    <AddToPlaylistButton
      videoId={videoId}
      videoTitle="TOC Finals"
      isInQueue={queue?.isInQueue}
      onAddToQueue={queue?.onAddToQueue}
      channelName={channelName}
      menuAlign={menuAlign}
      nextVideo={nav?.nextVideo}
      previousVideo={nav?.previousVideo}
      renderTrigger={(toggle, { inPlaylist, open, menuId }) => (
        <button
          type="button"
          onClick={toggle}
          aria-label={addToPlaylistLabel(inPlaylist)}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-controls={open ? menuId : undefined}
          data-in-playlist={inPlaylist}
        >
          trigger
        </button>
      )}
    />
  );
}

const trigger = () => document.querySelector<HTMLButtonElement>("button[data-in-playlist]")!;
const menu = () => document.querySelector('[role="menu"]')!;
const rows = () =>
  [...menu().querySelectorAll<HTMLLabelElement>("label")].filter((l) => l.querySelector('input[type="checkbox"]'));
const checkbox = (name: string) => rows().find((row) => row.textContent?.trim() === name)!.querySelector("input")!;
const favoriteIds = () => listVideoFavorites().map((favorite) => favorite.videoId);

async function openMenu() {
  await click(trigger());
  expect(menu()).not.toBeNull();
}

describe("Favorites in the add to playlist dropdown", () => {
  it("is the first row, ahead of the user's own playlists", async () => {
    createVideoPlaylist("Finals");
    createVideoPlaylist("Case ideas");
    mounted = await mount(renderButton());
    await openMenu();

    expect(rows().map((row) => row.textContent?.trim())).toEqual(["Favorites", "Finals", "Case ideas"]);
    expect(menu().textContent).toContain("Your default playlist");
  });

  it("describes the Favorites checkbox by its default-playlist hint", async () => {
    mounted = await mount(renderButton());
    await openMenu();

    const box = checkbox("Favorites");
    expect(box.type).toBe("checkbox");
    expect(box.disabled).toBe(false);
    const hint = document.getElementById(box.getAttribute("aria-describedby")!);
    expect(hint?.textContent).toContain("Star to add to My Favorites");
  });

  it("shows the current state: unchecked with a hollow star, then checked with a filled one", async () => {
    mounted = await mount(renderButton());
    await openMenu();

    const star = () => checkbox("Favorites").closest("label")!.querySelector("svg")!;
    expect(checkbox("Favorites").checked).toBe(false);
    expect(star().getAttribute("data-favorite")).toBe("false");

    await click(checkbox("Favorites"));
    expect(checkbox("Favorites").checked).toBe(true);
    expect(star().getAttribute("data-favorite")).toBe("true");
    expect(menu().textContent).toContain("In My Favorites");

    await click(checkbox("Favorites"));
    expect(checkbox("Favorites").checked).toBe(false);
    expect(star().getAttribute("data-favorite")).toBe("false");
  });

  it("writes the same favorites list the star did, and removes from it", async () => {
    mounted = await mount(renderButton("vid1"));
    await openMenu();

    await click(checkbox("Favorites"));
    expect(favoriteIds()).toEqual(["vid1"]);
    expect(JSON.parse(localStorage.getItem(VIDEO_FAVORITES_KEY)!)).toHaveLength(1);

    await click(checkbox("Favorites"));
    expect(favoriteIds()).toEqual([]);
  });

  it("shows a video already in existing favorites data as checked, with no migration", async () => {
    localStorage.setItem(VIDEO_FAVORITES_KEY, JSON.stringify(["vid1", "other"]));
    mounted = await mount(renderButton("vid1"));
    await openMenu();

    expect(checkbox("Favorites").checked).toBe(true);
    await click(checkbox("Favorites"));
    expect(favoriteIds()).toEqual(["other"]);
    expect(listUserPlaylists()).toEqual([]);
  });

  it("toggles from the keyboard", async () => {
    mounted = await mount(renderButton());
    await openMenu();

    const box = checkbox("Favorites");
    box.focus();
    expect(document.activeElement).toBe(box);
    // A native checkbox turns a Space press into a click.
    await click(box);
    expect(favoriteIds()).toEqual(["vid1"]);
  });
});

describe("Add to queue in the same dropdown", () => {
  it("leads the menu when the caller wires queue props", async () => {
    const onAddToQueue = vi.fn();
    mounted = await mount(renderButton("vid1", { isInQueue: false, onAddToQueue }));
    await openMenu();

    const queueItem = [...menu().querySelectorAll('[role="menuitem"]')].find((el) =>
      el.textContent?.includes("Add to queue"),
    ) as HTMLButtonElement;
    expect(queueItem).toBeTruthy();
    expect(queueItem.disabled).toBe(false);

    await click(queueItem);
    expect(onAddToQueue).toHaveBeenCalledOnce();
    expect(document.querySelector('[role="menu"]')).toBeNull();
  });

  it("shows In queue as disabled when the video is already queued", async () => {
    mounted = await mount(renderButton("vid1", { isInQueue: true, onAddToQueue: vi.fn() }));
    await openMenu();

    const queueItem = [...menu().querySelectorAll('[role="menuitem"]')].find((el) =>
      el.textContent?.includes("In queue"),
    ) as HTMLButtonElement;
    expect(queueItem.disabled).toBe(true);
  });

  it("omits the queue row when queue props are not given", async () => {
    mounted = await mount(renderButton());
    await openMenu();
    expect(menu().textContent).not.toContain("Add to queue");
    expect(menu().textContent).not.toContain("In queue");
  });
});

describe("Autoplay next in the same dropdown", () => {
  it("always offers the autoplay-next toggle and flips the player store", async () => {
    mounted = await mount(renderButton());
    await openMenu();

    const autoplayItem = [...menu().querySelectorAll('[role="menuitemcheckbox"]')].find((el) =>
      el.textContent?.includes(AUTOPLAY_NEXT_LABEL),
    ) as HTMLButtonElement;
    expect(autoplayItem).toBeTruthy();
    expect(autoplayItem.getAttribute("aria-checked")).toBe("true");
    expect(useVideoPlayerStore.getState().autoplay).toBe(true);

    await click(autoplayItem);
    expect(useVideoPlayerStore.getState().autoplay).toBe(false);
    expect(autoplayItem.getAttribute("aria-checked")).toBe("false");

    await click(autoplayItem);
    expect(useVideoPlayerStore.getState().autoplay).toBe(true);
  });
});

describe("Next / Previous video in the same dropdown", () => {
  it("omits the rows when the watch page has not wired them", async () => {
    mounted = await mount(renderButton());
    await openMenu();
    expect(menu().querySelector('[aria-label="Next video"]')).toBeNull();
    expect(menu().querySelector('[aria-label="Previous video"]')).toBeNull();
  });

  it("places Next then Previous after Autoplay and navigates when enabled", async () => {
    const onNext = vi.fn();
    const onPrevious = vi.fn();
    mounted = await mount(
      renderButton("vid1", undefined, undefined, undefined, {
        nextVideo: { onSelect: onNext },
        previousVideo: { onSelect: onPrevious },
      }),
    );
    await openMenu();

    const labels = [...menu().querySelectorAll('[role="menuitem"], [role="menuitemcheckbox"]')].map(
      (el) => el.getAttribute("aria-label") ?? el.textContent?.trim(),
    );
    const autoplayAt = labels.findIndex((label) => label?.includes(AUTOPLAY_NEXT_LABEL));
    expect(labels[autoplayAt + 1]).toBe("Next video");
    expect(labels[autoplayAt + 2]).toBe("Previous video");

    await click(menu().querySelector<HTMLButtonElement>('[aria-label="Next video"]')!);
    expect(onNext).toHaveBeenCalledOnce();
    expect(document.querySelector('[role="menu"]')).toBeNull();

    await openMenu();
    await click(menu().querySelector<HTMLButtonElement>('[aria-label="Previous video"]')!);
    expect(onPrevious).toHaveBeenCalledOnce();
  });

  it("disables a neighbor with no target", async () => {
    const onNext = vi.fn();
    mounted = await mount(
      renderButton("vid1", undefined, undefined, undefined, {
        nextVideo: { onSelect: onNext, disabled: true },
        previousVideo: { onSelect: vi.fn(), disabled: true },
      }),
    );
    await openMenu();

    const next = menu().querySelector<HTMLButtonElement>('[aria-label="Next video"]')!;
    expect(next.disabled).toBe(true);
    await click(next);
    expect(onNext).not.toHaveBeenCalled();
  });
});

describe("Follow channel in the same dropdown", () => {
  it("omits the follow row when no channel is given", async () => {
    mounted = await mount(renderButton());
    await openMenu();
    expect(document.querySelector('[data-testid="follow-channel"]')).toBeNull();
  });

  it("offers Follow / Unfollow for the channel and writes the followed-channel store", async () => {
    mounted = await mount(renderButton("vid1", undefined, "NDT"));
    await openMenu();

    const follow = document.querySelector<HTMLButtonElement>('[data-testid="follow-channel"]')!;
    expect(follow).toBeTruthy();
    expect(follow.getAttribute("aria-label")).toBe("Follow NDT");
    expect(follow.getAttribute("aria-checked")).toBe("false");
    expect(follow.dataset.followed).toBe("false");

    await click(follow);
    expect(follow.getAttribute("aria-label")).toBe("Unfollow NDT");
    expect(follow.getAttribute("aria-checked")).toBe("true");
    expect(follow.dataset.followed).toBe("true");
    expect(listFollowedChannels().map((channel) => channel.name)).toEqual(["NDT"]);

    await click(follow);
    expect(follow.getAttribute("aria-label")).toBe("Follow NDT");
    expect(listFollowedChannels()).toEqual([]);
  });
});

describe("the add to playlist trigger's indicator", () => {
  it("is off for a video in no playlist", async () => {
    mounted = await mount(renderButton());
    expect(trigger().dataset.inPlaylist).toBe("false");
    expect(trigger().getAttribute("aria-label")).toBe("Add to playlist");
  });

  it("turns on when the video is only in Favorites, and off again when removed", async () => {
    mounted = await mount(renderButton());
    await openMenu();

    await click(checkbox("Favorites"));
    expect(trigger().dataset.inPlaylist).toBe("true");
    expect(trigger().getAttribute("aria-label")).toBe("Add to playlist (in a playlist)");

    await click(checkbox("Favorites"));
    expect(trigger().dataset.inPlaylist).toBe("false");
  });

  it("turns on when the video is only in a user playlist", async () => {
    createVideoPlaylist("Finals");
    mounted = await mount(renderButton());
    await openMenu();

    await click(checkbox("Finals"));
    expect(trigger().dataset.inPlaylist).toBe("true");
  });

  it("stays on while any playlist still holds the video", async () => {
    createVideoPlaylist("Finals");
    mounted = await mount(renderButton());
    await openMenu();

    await click(checkbox("Favorites"));
    await click(checkbox("Finals"));
    await click(checkbox("Favorites"));
    expect(trigger().dataset.inPlaylist).toBe("true");

    await click(checkbox("Finals"));
    expect(trigger().dataset.inPlaylist).toBe("false");
  });

  it("is already on at mount for a video saved earlier", async () => {
    setVideoInPlaylist(FAVORITES_PLAYLIST_ID, "vid1", true);
    mounted = await mount(renderButton());
    expect(trigger().dataset.inPlaylist).toBe("true");
  });

  it("follows a change made elsewhere, such as another tab", async () => {
    mounted = await mount(renderButton());
    expect(trigger().dataset.inPlaylist).toBe("false");

    await flush(() => {
      localStorage.setItem(VIDEO_FAVORITES_KEY, JSON.stringify(["vid1"]));
      window.dispatchEvent(new StorageEvent("storage", { key: VIDEO_FAVORITES_KEY }));
    });
    expect(trigger().dataset.inPlaylist).toBe("true");
  });
});

describe("add to playlist menu alignment", () => {
  it("defaults to start-aligned for card and list surfaces", async () => {
    mounted = await mount(renderButton());
    await openMenu();
    expect(menu().className).toContain("left-0");
    expect(menu().className).not.toContain("right-0");
  });

  it("end-aligns when the watch toolbar asks so labels stay on-screen", async () => {
    mounted = await mount(renderButton("vid1", undefined, undefined, "end"));
    await openMenu();
    expect(menu().className).toContain("right-0");
    expect(menu().className).not.toContain("left-0");
  });
});
