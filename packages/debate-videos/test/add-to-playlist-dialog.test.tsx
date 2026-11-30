// @vitest-environment jsdom
/**
 * @fileoverview The "add to playlist" dialog now carries My Favorites, since
 * the standalone star is gone: Favorites is the first, default row with a
 * star that fills while the video is in it; ticking it writes the very same
 * favorites list as before (existing data untouched); and the trigger shows
 * whether the video is in any playlist, Favorites included.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AddToPlaylistButton, addToPlaylistLabel } from "../src/components/videos/playlists/AddToPlaylistButton";
import {
  FAVORITES_PLAYLIST_ID,
  createVideoPlaylist,
  listUserPlaylists,
  setVideoInPlaylist,
} from "../src/state/videoPlaylists";
import { VIDEO_FAVORITES_KEY, listVideoFavorites } from "../src/state/videoLibrary";
import { resetSignInPrompts, subscribeToSignInPrompts } from "@debate-ai/research-evidence/src/account-sync/sign-in-prompt";
import { setToolRecordSyncEnabled } from "@debate-ai/research-evidence/src/account-sync/tool-record-mirror";
import { click, flush, mount, type Mounted } from "./helpers/mount";

let mounted: Mounted | null = null;

beforeEach(() => {
  localStorage.clear();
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

function renderButton(videoId = "vid1") {
  return (
    <AddToPlaylistButton
      videoId={videoId}
      videoTitle="TOC Finals"
      renderTrigger={(open, { inPlaylist }) => (
        <button type="button" onClick={open} aria-label={addToPlaylistLabel(inPlaylist)} data-in-playlist={inPlaylist}>
          trigger
        </button>
      )}
    />
  );
}

const trigger = () => document.querySelector<HTMLButtonElement>("button[data-in-playlist]")!;
const dialog = () => document.querySelector('[role="dialog"]')!;
const rows = () => [...dialog().querySelectorAll<HTMLLabelElement>("label")].filter((l) => l.querySelector('input[type="checkbox"]'));
const checkbox = (name: string) => rows().find((row) => row.textContent?.trim() === name)!.querySelector("input")!;
const favoriteIds = () => listVideoFavorites().map((favorite) => favorite.videoId);

async function openDialog() {
  await click(trigger());
  expect(dialog()).not.toBeNull();
}

describe("Favorites in the add to playlist dialog", () => {
  it("is the first row, ahead of the user's own playlists", async () => {
    createVideoPlaylist("Finals");
    createVideoPlaylist("Case ideas");
    mounted = await mount(renderButton());
    await openDialog();

    expect(rows().map((row) => row.textContent?.trim())).toEqual(["Favorites", "Finals", "Case ideas"]);
    expect(dialog().textContent).toContain("Your default playlist");
  });

  it("describes the Favorites checkbox by its default-playlist hint", async () => {
    mounted = await mount(renderButton());
    await openDialog();

    const box = checkbox("Favorites");
    expect(box.type).toBe("checkbox");
    expect(box.disabled).toBe(false);
    const hint = document.getElementById(box.getAttribute("aria-describedby")!);
    expect(hint?.textContent).toContain("Star to add to My Favorites");
  });

  it("shows the current state: unchecked with a hollow star, then checked with a filled one", async () => {
    mounted = await mount(renderButton());
    await openDialog();

    const star = () => checkbox("Favorites").closest("label")!.querySelector("svg")!;
    expect(checkbox("Favorites").checked).toBe(false);
    expect(star().getAttribute("data-favorite")).toBe("false");

    await click(checkbox("Favorites"));
    expect(checkbox("Favorites").checked).toBe(true);
    expect(star().getAttribute("data-favorite")).toBe("true");
    expect(dialog().textContent).toContain("In My Favorites");

    await click(checkbox("Favorites"));
    expect(checkbox("Favorites").checked).toBe(false);
    expect(star().getAttribute("data-favorite")).toBe("false");
  });

  it("writes the same favorites list the star did, and removes from it", async () => {
    mounted = await mount(renderButton("vid1"));
    await openDialog();

    await click(checkbox("Favorites"));
    expect(favoriteIds()).toEqual(["vid1"]);
    expect(JSON.parse(localStorage.getItem(VIDEO_FAVORITES_KEY)!)).toHaveLength(1);

    await click(checkbox("Favorites"));
    expect(favoriteIds()).toEqual([]);
  });

  it("shows a video already in existing favorites data as checked, with no migration", async () => {
    localStorage.setItem(VIDEO_FAVORITES_KEY, JSON.stringify(["vid1", "other"]));
    mounted = await mount(renderButton("vid1"));
    await openDialog();

    expect(checkbox("Favorites").checked).toBe(true);
    await click(checkbox("Favorites"));
    expect(favoriteIds()).toEqual(["other"]);
    expect(listUserPlaylists()).toEqual([]);
  });

  it("toggles from the keyboard", async () => {
    mounted = await mount(renderButton());
    await openDialog();

    const box = checkbox("Favorites");
    box.focus();
    expect(document.activeElement).toBe(box);
    // A native checkbox turns a Space press into a click.
    await click(box);
    expect(favoriteIds()).toEqual(["vid1"]);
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
    await openDialog();

    await click(checkbox("Favorites"));
    expect(trigger().dataset.inPlaylist).toBe("true");
    expect(trigger().getAttribute("aria-label")).toBe("Add to playlist (in a playlist)");

    await click(checkbox("Favorites"));
    expect(trigger().dataset.inPlaylist).toBe("false");
  });

  it("turns on when the video is only in a user playlist", async () => {
    createVideoPlaylist("Finals");
    mounted = await mount(renderButton());
    await openDialog();

    await click(checkbox("Finals"));
    expect(trigger().dataset.inPlaylist).toBe("true");
  });

  it("stays on while any playlist still holds the video", async () => {
    createVideoPlaylist("Finals");
    mounted = await mount(renderButton());
    await openDialog();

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
