// @vitest-environment jsdom
/**
 * @fileoverview The playlist dropdown on My Playlists: it lists Favorites, the
 * user's playlists and the pre-made ones in separate groups, opens a name
 * dialog from "Create new playlist", renames and deletes only the user's own
 * playlists, and states the 50-playlist limit. Also the per-video "add to
 * playlist" dialog.
 */

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { act } from "react";
import { PlaylistManager } from "../src/components/videos/playlists/PlaylistManager";
import { AddToPlaylistButton } from "../src/components/videos/playlists/AddToPlaylistButton";
import {
  FAVORITES_PLAYLIST_ID,
  MAX_USER_PLAYLISTS,
  PLAYLIST_LIMIT_MESSAGE,
  VIDEO_PLAYLISTS_KEY,
  VIDEO_SELECTED_PLAYLIST_KEY,
  createVideoPlaylist,
  listUserPlaylists,
  readSelectedPlaylistId,
  writeSelectedPlaylistId,
} from "../src/state/videoPlaylists";
import { followChannel } from "../src/state/videoFollowedChannels";
import { listVideoFavorites } from "../src/state/videoLibrary";
import { resetSignInPrompts, subscribeToSignInPrompts } from "@debate-ai/research-evidence/src/account-sync/sign-in-prompt";
import { setToolRecordSyncEnabled } from "@debate-ai/research-evidence/src/account-sync/tool-record-mirror";
import { click, flush, mount, type, type Mounted } from "./helpers/mount";

let mounted: Mounted | null = null;

beforeAll(() => {
  // Radix Select leans on pointer APIs jsdom does not implement.
  const proto = HTMLElement.prototype as unknown as Record<string, unknown>;
  proto.hasPointerCapture ??= () => false;
  proto.setPointerCapture ??= () => {};
  proto.releasePointerCapture ??= () => {};
  proto.scrollIntoView ??= () => {};
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  (globalThis as { PointerEvent?: unknown }).PointerEvent ??= class extends MouseEvent {
    pointerType = "mouse";
  };
});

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

const trigger = () => document.querySelector<HTMLButtonElement>('[data-testid="playlist-select"]')!;

function button(label: string): HTMLButtonElement {
  const found = [...document.querySelectorAll("button")].find(
    (b) => b.textContent?.trim() === label || b.getAttribute("aria-label") === label,
  );
  if (!found) throw new Error(`No button ${label}`);
  return found as HTMLButtonElement;
}

const maybeButton = (label: string) =>
  [...document.querySelectorAll("button")].find(
    (b) => b.textContent?.trim() === label || b.getAttribute("aria-label") === label,
  );

async function openDropdown() {
  await flush(() => {
    trigger().dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, button: 0, ctrlKey: false, pointerType: "mouse" } as PointerEventInit));
  });
  expect(document.querySelector('[role="listbox"]')).not.toBeNull();
}

const options = () => [...document.querySelectorAll<HTMLElement>('[role="option"]')];
const optionLabels = () => options().map((option) => option.textContent?.trim());

async function choose(label: string) {
  const option = options().find((o) => o.textContent?.trim() === label);
  if (!option) throw new Error(`No option ${label}`);
  await flush(() => {
    option.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, cancelable: true, button: 0, pointerType: "mouse" } as PointerEventInit));
    option.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  });
}

async function submitForm() {
  const form = document.querySelector("form")!;
  await flush(() => {
    form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });
}

const input = () => document.querySelector<HTMLInputElement>('[role="dialog"] input')!;

describe("PlaylistManager dropdown", () => {
  it("selects Favorites by default and says it is the default playlist", async () => {
    mounted = await mount(<PlaylistManager videoCount={3} />);
    expect(trigger().textContent).toContain("Favorites");
    expect(document.querySelector('[data-testid="playlist-summary"]')?.textContent).toBe("Default playlist · 3 videos");
    expect(maybeButton("Rename playlist")).toBeUndefined();
    expect(maybeButton("Delete playlist")).toBeUndefined();
  });

  it("lists Favorites, the user's playlists, the pre-made ones and a create entry", async () => {
    createVideoPlaylist("Finals");
    mounted = await mount(<PlaylistManager />);
    await openDropdown();

    const labels = optionLabels();
    expect(labels.slice(0, 2)).toEqual(["Favorites", "Finals"]);
    expect(labels).toEqual(expect.arrayContaining(["Greatest PF", "Greatest Policy"]));
    expect(labels).not.toContain("Greatest Worlds");
    expect(labels).not.toContain("Greatest Congress");
    const premadeLabels = labels.slice(2, -1);
    expect(premadeLabels[0]).toBe("Greatest PF");
    expect(premadeLabels.slice(4, -1).every((label) => /^Top 10 .* Lectures?$/.test(label ?? ""))).toBe(true);
    expect(premadeLabels.slice(4, -1).length).toBeGreaterThan(5);
    expect(premadeLabels[premadeLabels.length - 1]).toBe("Greatest of All Time 300");
    expect(labels[labels.length - 1]).toBe("+ Create new playlist");

    const groupNames = [...document.querySelectorAll('[role="listbox"] [role="group"]')].map((group) =>
      group.getAttribute("aria-labelledby") ? document.getElementById(group.getAttribute("aria-labelledby")!)?.textContent : null,
    );
    expect(groupNames).toEqual(["My playlists", "Pre-made playlists"]);
  });

  it("switches to a pre-made playlist, marks it read-only and offers no rename or delete", async () => {
    mounted = await mount(<PlaylistManager />);
    await openDropdown();
    await choose("Greatest PF");

    expect(readSelectedPlaylistId()).toBe("greatest-pf");
    expect(trigger().textContent).toContain("Greatest PF");
    expect(document.querySelector('[data-testid="playlist-summary"]')?.textContent).toContain("read-only");
    expect(maybeButton("Rename playlist")).toBeUndefined();
    expect(maybeButton("Delete playlist")).toBeUndefined();
  });

  it("remembers the selection across mounts", async () => {
    createVideoPlaylist("Finals");
    writeSelectedPlaylistId(listUserPlaylists()[0]!.id);
    mounted = await mount(<PlaylistManager />);
    expect(trigger().textContent).toContain("Finals");
  });

  it("falls back to Favorites when the stored playlist no longer exists", async () => {
    localStorage.setItem(VIDEO_SELECTED_PLAYLIST_KEY, "pl_deleted_elsewhere");
    mounted = await mount(<PlaylistManager />);
    expect(trigger().textContent).toContain("Favorites");
  });

  it("lists followed channels and can unfollow the selected one", async () => {
    followChannel("Victory Briefs");
    mounted = await mount(<PlaylistManager videoCount={2} />);
    await openDropdown();

    const labels = optionLabels();
    expect(labels).toContain("Victory Briefs");
    const groupNames = [...document.querySelectorAll('[role="listbox"] [role="group"]')].map((group) =>
      group.getAttribute("aria-labelledby")
        ? document.getElementById(group.getAttribute("aria-labelledby")!)?.textContent
        : null,
    );
    expect(groupNames).toEqual(["My playlists", "Followed channels", "Pre-made playlists"]);

    await choose("Victory Briefs");
    expect(readSelectedPlaylistId()).toBe("ch_victory-briefs");
    expect(document.querySelector('[data-testid="playlist-summary"]')?.textContent).toContain(
      "1 of 50 followed channels",
    );
    expect(document.querySelector('[data-testid="unfollow-channel"]')).not.toBeNull();

    await click(document.querySelector<HTMLButtonElement>('[data-testid="unfollow-channel"]')!);
    await click(document.querySelector<HTMLButtonElement>('[data-testid="confirm-unfollow-channel"]')!);
    expect(readSelectedPlaylistId()).toBe(FAVORITES_PLAYLIST_ID);
    expect(trigger().textContent).toContain("Favorites");
  });
});

describe("creating a playlist", () => {
  it("asks for a name, creates the playlist and selects it", async () => {
    mounted = await mount(<PlaylistManager />);
    await openDropdown();
    await choose("+ Create new playlist");

    expect(document.body.textContent).toContain("Create new playlist");
    await type(input(), "  Round robin  ");
    await submitForm();

    const [created] = listUserPlaylists();
    expect(created?.name).toBe("Round robin");
    expect(readSelectedPlaylistId()).toBe(created?.id);
    expect(trigger().textContent).toContain("Round robin");
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(document.querySelector('[data-testid="playlist-summary"]')?.textContent).toBe("1 of 50 playlists");
  });

  it("shows why a name was refused and keeps the dialog open", async () => {
    createVideoPlaylist("Finals");
    mounted = await mount(<PlaylistManager />);
    await openDropdown();
    await choose("+ Create new playlist");

    await submitForm();
    expect(document.querySelector('[role="alert"]')?.textContent).toBe("Enter a name for the playlist.");

    await type(input(), "finals");
    await submitForm();
    expect(document.querySelector('[role="alert"]')?.textContent).toContain("already have a playlist");
    expect(input().getAttribute("aria-invalid")).toBe("true");

    await type(input(), "Greatest PF");
    await submitForm();
    expect(document.querySelector('[role="alert"]')?.textContent).toContain("reserved");
    expect(listUserPlaylists()).toHaveLength(1);
  });

  it("limits the name's length in the field", async () => {
    mounted = await mount(<PlaylistManager />);
    await openDropdown();
    await choose("+ Create new playlist");
    expect(input().maxLength).toBe(60);
  });

  it("cancels without creating anything", async () => {
    mounted = await mount(<PlaylistManager />);
    await openDropdown();
    await choose("+ Create new playlist");
    await click(button("Cancel"));
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(listUserPlaylists()).toEqual([]);
  });

  it("states the limit at 50 playlists and disables creating another", async () => {
    const full = Array.from({ length: MAX_USER_PLAYLISTS }, (_, i) => ({
      id: `pl_${i}`,
      name: `List ${i}`,
      videoIds: [],
      createdAt: new Date(0).toISOString(),
      updatedAt: new Date(0).toISOString(),
    }));
    localStorage.setItem(VIDEO_PLAYLISTS_KEY, JSON.stringify(full));
    mounted = await mount(<PlaylistManager />);

    expect(document.querySelector('[role="status"]')?.textContent).toBe(PLAYLIST_LIMIT_MESSAGE);
    await openDropdown();
    const create = options().find((option) => option.textContent?.trim() === "+ Create new playlist")!;
    expect(create.getAttribute("aria-disabled")).toBe("true");
  });

  it("shows no limit message below the limit", async () => {
    createVideoPlaylist("Finals");
    mounted = await mount(<PlaylistManager />);
    expect(document.querySelector('[role="status"]')).toBeNull();
  });
});

describe("renaming and deleting", () => {
  async function mountWithSelectedPlaylist() {
    const created = createVideoPlaylist("Finals");
    if (!created.ok) throw new Error(created.error);
    createVideoPlaylist("Semis");
    writeSelectedPlaylistId(created.playlist.id);
    mounted = await mount(<PlaylistManager />);
    return created.playlist.id;
  }

  it("renames the selected playlist", async () => {
    await mountWithSelectedPlaylist();
    await click(button("Rename playlist"));
    expect(input().value).toBe("Finals");
    await type(input(), "Octofinals");
    await submitForm();

    expect(listUserPlaylists().map((playlist) => playlist.name)).toEqual(["Octofinals", "Semis"]);
    expect(trigger().textContent).toContain("Octofinals");
  });

  it("refuses to rename onto another playlist's name", async () => {
    await mountWithSelectedPlaylist();
    await click(button("Rename playlist"));
    await type(input(), "semis");
    await submitForm();
    expect(document.querySelector('[role="alert"]')?.textContent).toContain("already have");
    expect(listUserPlaylists()[0]?.name).toBe("Finals");
  });

  it("asks before deleting, then returns to Favorites", async () => {
    const id = await mountWithSelectedPlaylist();
    await click(button("Delete playlist"));
    expect(document.body.textContent).toContain("Delete “Finals”?");
    expect(listUserPlaylists()).toHaveLength(2);

    const confirm = [...document.querySelectorAll('[role="dialog"] button')].find(
      (b) => b.textContent?.trim() === "Delete playlist",
    )!;
    await click(confirm);
    expect(listUserPlaylists().map((playlist) => playlist.id)).not.toContain(id);
    expect(readSelectedPlaylistId()).toBe(FAVORITES_PLAYLIST_ID);
    expect(trigger().textContent).toContain("Favorites");
  });

  it("keeps the playlist when the delete is cancelled", async () => {
    await mountWithSelectedPlaylist();
    await click(button("Delete playlist"));
    await click(button("Cancel"));
    expect(listUserPlaylists()).toHaveLength(2);
  });
});

describe("AddToPlaylistButton", () => {
  const trigger = (toggle: () => void) => (
    <button type="button" onClick={toggle}>
      Add to playlist
    </button>
  );

  const checkbox = (name: string) =>
    [...document.querySelectorAll<HTMLInputElement>('[role="menu"] input[type="checkbox"]')].find(
      (box) => box.closest("label")?.textContent?.trim() === name,
    )!;

  it("lists Favorites first and the user's playlists, but not the pre-made ones", async () => {
    createVideoPlaylist("Finals");
    mounted = await mount(<AddToPlaylistButton videoId="vid1" videoTitle="TOC Finals" renderTrigger={trigger} />);
    await click(button("Add to playlist"));

    const labels = [...document.querySelectorAll('[role="menu"] label')]
      .map((label) => label.textContent?.trim())
      .filter((text) => text === "Favorites" || text === "Finals" || text?.startsWith("Greatest"));
    expect(labels).toEqual(["Favorites", "Finals"]);
    expect(document.querySelector('[role="menu"]')?.getAttribute("aria-label")).toBe(
      "Add “TOC Finals” to playlist",
    );
  });

  it("adds a video to a playlist and to Favorites, and removes it again", async () => {
    createVideoPlaylist("Finals");
    mounted = await mount(<AddToPlaylistButton videoId="vid1" renderTrigger={trigger} />);
    await click(button("Add to playlist"));

    await click(checkbox("Finals"));
    expect(listUserPlaylists()[0]?.videoIds).toEqual(["vid1"]);
    expect(checkbox("Finals").checked).toBe(true);

    await click(checkbox("Favorites"));
    expect(listVideoFavorites().map((favorite) => favorite.videoId)).toEqual(["vid1"]);

    await click(checkbox("Finals"));
    expect(listUserPlaylists()[0]?.videoIds).toEqual([]);
  });

  it("creates a playlist and puts the video straight into it", async () => {
    mounted = await mount(<AddToPlaylistButton videoId="vid1" renderTrigger={trigger} />);
    await click(button("Add to playlist"));

    await type(document.querySelector<HTMLInputElement>('[role="menu"] input[type="text"], [role="menu"] input:not([type])')!, "Case ideas");
    await click(button("Create and add"));

    const [created] = listUserPlaylists();
    expect(created).toMatchObject({ name: "Case ideas", videoIds: ["vid1"] });
    expect(checkbox("Case ideas").checked).toBe(true);
  });

  it("explains a refused name", async () => {
    createVideoPlaylist("Finals");
    mounted = await mount(<AddToPlaylistButton videoId="vid1" renderTrigger={trigger} />);
    await click(button("Add to playlist"));
    await type(document.querySelector<HTMLInputElement>('[role="menu"] input:not([type="checkbox"])')!, "Finals");
    await click(button("Create and add"));
    expect(document.querySelector('[role="alert"]')?.textContent).toContain("already have");
  });

  it("shows the limit instead of the create form at 50 playlists", async () => {
    const full = Array.from({ length: MAX_USER_PLAYLISTS }, (_, i) => ({
      id: `pl_${i}`,
      name: `List ${i}`,
      videoIds: [],
      createdAt: new Date(0).toISOString(),
      updatedAt: new Date(0).toISOString(),
    }));
    localStorage.setItem(VIDEO_PLAYLISTS_KEY, JSON.stringify(full));
    mounted = await mount(<AddToPlaylistButton videoId="vid1" renderTrigger={trigger} />);
    await click(button("Add to playlist"));

    expect(document.querySelector('[role="status"]')?.textContent).toBe(PLAYLIST_LIMIT_MESSAGE);
    expect(maybeButton("Create and add")).toBeUndefined();
  });

  it("does not let clicks reach a surrounding row", async () => {
    const onRowClick = vi.fn();
    mounted = await mount(
      <div onClick={onRowClick}>
        <AddToPlaylistButton videoId="vid1" renderTrigger={trigger} />
      </div>,
    );
    await click(button("Add to playlist"));
    await click(checkbox("Favorites"));
    await act(async () => {});
    expect(onRowClick).not.toHaveBeenCalled();
  });
});
