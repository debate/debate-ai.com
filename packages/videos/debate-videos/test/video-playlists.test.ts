/**
 * @fileoverview Pins the playlist logic behind My Playlists: the 50-playlist
 * limit, naming rules, Favorites being a protected default that keeps every
 * existing favourite, the read-only pre-made lists, and what each
 * selection asks the video feed for.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import {
  FAVORITES_PLAYLIST_ID,
  MAX_PLAYLIST_NAME_LENGTH,
  MAX_USER_PLAYLISTS,
  MAX_VIDEOS_PER_PLAYLIST,
  PLAYLIST_LIMIT_MESSAGE,
  VIDEO_PLAYLISTS_KEY,
  VIDEO_SELECTED_PLAYLIST_KEY,
  createVideoPlaylist,
  deleteVideoPlaylist,
  isAtPlaylistLimit,
  listUserPlaylists,
  normalizePlaylists,
  playlistIdsContaining,
  readSelectedPlaylistId,
  renameVideoPlaylist,
  resolvePlaylistFeed,
  resolvePlaylistSelection,
  setVideoInPlaylist,
  validatePlaylistName,
  videoPlaylistSharePath,
  writeSelectedPlaylistId,
} from "../src/state/videoPlaylists";
import {
  VIDEO_FAVORITES_KEY,
  listVideoFavorites,
  toggleVideoFavorite,
} from "../src/state/videoLibrary";
import {
  GREATEST_OF_ALL_TIME_ID,
  GREATEST_OF_ALL_TIME_LIMIT,
  PREMADE_PLAYLISTS,
  TOP_LECTURE_CATEGORIES,
  buildPremadePlaylists,
  findPremadePlaylist,
} from "../src/data/premade-playlists";
import { KNOWN_LECTURE_CATEGORY_KEYS, normalizeCategoryKey } from "../src/data/video-rows";
import { DEBATE_STYLE_LABELS } from "../src/types/videos";
import { resetSignInPrompts, subscribeToSignInPrompts } from "@debate-ai/research-evidence/src/account-sync/sign-in-prompt";
import { setToolRecordSyncEnabled } from "@debate-ai/research-evidence/src/account-sync/tool-record-mirror";

const AT = () => new Date("2026-03-01T12:00:00.000Z");

function installLocalStorage(): void {
  const store = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
    clear: () => store.clear(),
  });
}

let nextId = 0;
const newId = () => `pl_${nextId++}`;
const create = (name: string) => createVideoPlaylist(name, { now: AT, newId });

beforeEach(() => {
  installLocalStorage();
  vi.stubGlobal("window", undefined);
  vi.stubGlobal("StorageEvent", undefined);
  vi.stubGlobal("fetch", async () => new Response("{}", { status: 200 }));
  resetSignInPrompts();
  subscribeToSignInPrompts(() => {});
  nextId = 0;
});

afterEach(() => {
  setToolRecordSyncEnabled(false);
  resetSignInPrompts();
  vi.unstubAllGlobals();
});

describe("validatePlaylistName", () => {
  it("trims and collapses whitespace", () => {
    expect(validatePlaylistName("  Case   studies ", [])).toEqual({ ok: true, name: "Case studies" });
  });

  it("rejects an empty or blank name", () => {
    expect(validatePlaylistName("", []).ok).toBe(false);
    expect(validatePlaylistName("   ", [])).toMatchObject({ ok: false, error: "Enter a name for the playlist." });
  });

  it("enforces the length limit on the trimmed name", () => {
    expect(validatePlaylistName(` ${"a".repeat(MAX_PLAYLIST_NAME_LENGTH)} `, []).ok).toBe(true);
    expect(validatePlaylistName("a".repeat(MAX_PLAYLIST_NAME_LENGTH + 1), []).ok).toBe(false);
  });

  it("rejects a name the user already has, ignoring case and spacing", () => {
    const existing = [{ id: "a", name: "Finals" }];
    expect(validatePlaylistName(" finals ", existing)).toMatchObject({ ok: false });
    expect(validatePlaylistName("Semis", existing).ok).toBe(true);
  });

  it("lets a playlist keep its own name when renaming", () => {
    expect(validatePlaylistName("Finals", [{ id: "a", name: "Finals" }], "a").ok).toBe(true);
  });

  it("reserves Favorites and the pre-made names", () => {
    expect(validatePlaylistName("favorites", []).ok).toBe(false);
    expect(validatePlaylistName("My Favorites", []).ok).toBe(false);
    expect(validatePlaylistName("greatest pf", []).ok).toBe(false);
    expect(validatePlaylistName("Greatest Policy", [])).toMatchObject({ ok: false });
  });
});

describe("creating playlists", () => {
  it("creates an empty playlist and stores it", () => {
    const result = create("  Aff cases ");
    expect(result).toMatchObject({ ok: true, playlist: { id: "pl_0", name: "Aff cases", videoIds: [] } });
    expect(listUserPlaylists().map((playlist) => playlist.name)).toEqual(["Aff cases"]);
  });

  it("refuses a bad name without writing anything", () => {
    expect(create("").ok).toBe(false);
    create("One");
    expect(create("one").ok).toBe(false);
    expect(listUserPlaylists()).toHaveLength(1);
  });

  it("allows exactly 50 playlists and refuses the 51st with a clear message", () => {
    for (let i = 0; i < MAX_USER_PLAYLISTS; i++) expect(create(`List ${i}`).ok).toBe(true);
    expect(isAtPlaylistLimit()).toBe(true);

    const over = create("One too many");
    expect(over).toEqual({ ok: false, error: PLAYLIST_LIMIT_MESSAGE });
    expect(PLAYLIST_LIMIT_MESSAGE).toContain("50");
    expect(listUserPlaylists()).toHaveLength(MAX_USER_PLAYLISTS);
  });

  it("frees a slot when a playlist is deleted", () => {
    for (let i = 0; i < MAX_USER_PLAYLISTS; i++) create(`List ${i}`);
    expect(deleteVideoPlaylist("pl_3").ok).toBe(true);
    expect(isAtPlaylistLimit()).toBe(false);
    expect(create("Replacement").ok).toBe(true);
  });

  it("does not count the pre-made playlists toward the limit", () => {
    expect(PREMADE_PLAYLISTS.length).toBeGreaterThan(0);
    expect(listUserPlaylists()).toHaveLength(0);
    for (let i = 0; i < MAX_USER_PLAYLISTS; i++) expect(create(`List ${i}`).ok).toBe(true);
  });

  it("keeps playlists a sync brought in over the cap rather than dropping them", () => {
    const merged = Array.from({ length: MAX_USER_PLAYLISTS + 3 }, (_, i) => ({ id: `m${i}`, name: `M ${i}`, videoIds: [] }));
    localStorage.setItem(VIDEO_PLAYLISTS_KEY, JSON.stringify(merged));
    expect(listUserPlaylists()).toHaveLength(MAX_USER_PLAYLISTS + 3);
    expect(create("More").ok).toBe(false);
  });
});

describe("renaming and deleting", () => {
  it("renames a playlist and keeps its videos", () => {
    create("Old");
    setVideoInPlaylist("pl_0", "vid1", true, AT);
    const renamed = renameVideoPlaylist("pl_0", "New", AT);
    expect(renamed).toMatchObject({ ok: true, playlist: { name: "New", videoIds: ["vid1"] } });
    expect(listUserPlaylists()[0]?.name).toBe("New");
  });

  it("refuses a rename to a duplicate or reserved name", () => {
    create("A");
    create("B");
    expect(renameVideoPlaylist("pl_1", "a").ok).toBe(false);
    expect(renameVideoPlaylist("pl_1", "Favorites").ok).toBe(false);
  });

  it("cannot rename or delete Favorites or a pre-made playlist", () => {
    create("Mine");
    for (const id of [FAVORITES_PLAYLIST_ID, "greatest-pf"]) {
      expect(renameVideoPlaylist(id, "Other").ok).toBe(false);
      expect(deleteVideoPlaylist(id).ok).toBe(false);
    }
    expect(listUserPlaylists()).toHaveLength(1);
  });

  it("falls back to Favorites when the selected playlist is deleted", () => {
    create("Mine");
    writeSelectedPlaylistId("pl_0");
    deleteVideoPlaylist("pl_0");
    expect(readSelectedPlaylistId()).toBe(FAVORITES_PLAYLIST_ID);
  });

  it("leaves the selection alone when a different playlist is deleted", () => {
    create("A");
    create("B");
    writeSelectedPlaylistId("pl_1");
    deleteVideoPlaylist("pl_0");
    expect(readSelectedPlaylistId()).toBe("pl_1");
  });
});

describe("Favorites as the default playlist", () => {
  it("is the selection when nothing is stored", () => {
    expect(readSelectedPlaylistId()).toBe(FAVORITES_PLAYLIST_ID);
    expect(resolvePlaylistSelection(readSelectedPlaylistId(), [])).toMatchObject({ kind: "favorites", name: "Favorites" });
  });

  it("falls back to Favorites for a stored id that no longer exists", () => {
    expect(resolvePlaylistSelection("pl_gone", [])).toMatchObject({ kind: "favorites" });
    expect(resolvePlaylistSelection(null, [])).toMatchObject({ kind: "favorites" });
  });

  it("keeps every existing favourite, including the legacy bare-id format, with no migration step", () => {
    localStorage.setItem(VIDEO_FAVORITES_KEY, JSON.stringify(["abc", "def"]));
    const ids = listVideoFavorites().map((favorite) => favorite.videoId);
    expect(ids).toEqual(["abc", "def"]);
    expect(resolvePlaylistFeed(resolvePlaylistSelection(FAVORITES_PLAYLIST_ID, []), ids)).toEqual({
      ids: ["abc", "def"],
      query: null,
      limit: null,
    });
    expect(listUserPlaylists()).toEqual([]);
  });

  it("adds to and removes from the existing favourites store", () => {
    expect(setVideoInPlaylist(FAVORITES_PLAYLIST_ID, "abc", true, AT)).toEqual({ ok: true, changed: true });
    expect(listVideoFavorites().map((favorite) => favorite.videoId)).toEqual(["abc"]);
    expect(setVideoInPlaylist(FAVORITES_PLAYLIST_ID, "abc", true, AT)).toEqual({ ok: true, changed: false });
    expect(setVideoInPlaylist(FAVORITES_PLAYLIST_ID, "abc", false, AT)).toEqual({ ok: true, changed: true });
    expect(listVideoFavorites()).toEqual([]);
  });

  it("stays in step with the one-click star", () => {
    toggleVideoFavorite("abc", AT);
    expect(setVideoInPlaylist(FAVORITES_PLAYLIST_ID, "abc", true, AT).ok).toBe(true);
    expect(playlistIdsContaining("abc")).toEqual([FAVORITES_PLAYLIST_ID]);
  });
});

describe("adding videos to user playlists", () => {
  it("adds, removes and reports membership", () => {
    create("Mine");
    expect(setVideoInPlaylist("pl_0", "vid1", true, AT)).toEqual({ ok: true, changed: true });
    expect(setVideoInPlaylist("pl_0", "vid1", true, AT)).toEqual({ ok: true, changed: false });
    toggleVideoFavorite("vid1", AT);
    expect(playlistIdsContaining("vid1")).toEqual([FAVORITES_PLAYLIST_ID, "pl_0"]);
    expect(setVideoInPlaylist("pl_0", "vid1", false, AT)).toEqual({ ok: true, changed: true });
    expect(playlistIdsContaining("vid1")).toEqual([FAVORITES_PLAYLIST_ID]);
  });

  it("lets one video live in several playlists", () => {
    create("A");
    create("B");
    setVideoInPlaylist("pl_0", "vid1", true, AT);
    setVideoInPlaylist("pl_1", "vid1", true, AT);
    expect(playlistIdsContaining("vid1")).toEqual(["pl_0", "pl_1"]);
  });

  it("refuses a playlist that does not exist", () => {
    expect(setVideoInPlaylist("pl_missing", "vid1", true, AT)).toMatchObject({ ok: false });
  });

  it("caps how many videos one playlist holds", () => {
    create("Big");
    const full = Array.from({ length: MAX_VIDEOS_PER_PLAYLIST }, (_, i) => `v${i}`);
    localStorage.setItem(
      VIDEO_PLAYLISTS_KEY,
      JSON.stringify([{ id: "pl_0", name: "Big", videoIds: full, createdAt: AT().toISOString() }]),
    );
    expect(setVideoInPlaylist("pl_0", "extra", true, AT)).toMatchObject({ ok: false });
    expect(setVideoInPlaylist("pl_0", "v0", false, AT).ok).toBe(true);
  });
});

describe("normalizing stored playlists", () => {
  it("drops records without an id or name, and one that tries to be Favorites", () => {
    const result = normalizePlaylists([
      null,
      "text",
      { name: "No id" },
      { id: "x" },
      { id: FAVORITES_PLAYLIST_ID, name: "Spoof" },
      { id: "ok", name: "Fine", videoIds: ["a"] },
    ]);
    expect(result.map((playlist) => playlist.id)).toEqual(["ok"]);
  });

  it("de-duplicates ids and member videos, and repairs missing fields", () => {
    const [playlist, ...rest] = normalizePlaylists([
      { id: "p", name: "First", videoIds: ["a", "a", "b", 7, ""] },
      { id: "p", name: "  Second  " },
    ]);
    expect(rest).toEqual([]);
    expect(playlist).toMatchObject({ id: "p", name: "Second", videoIds: [] });
    expect(playlist?.createdAt).toBe(new Date(0).toISOString());
    expect(normalizePlaylists([{ id: "q", name: "Q", videoIds: ["a", "a", "b"] }])[0]?.videoIds).toEqual(["a", "b"]);
  });

  it("returns an empty list for a corrupt store", () => {
    localStorage.setItem(VIDEO_PLAYLISTS_KEY, "{not json");
    expect(listUserPlaylists()).toEqual([]);
  });

  it("defaults isPublic to false and keeps an explicit true", () => {
    expect(normalizePlaylists([{ id: "p", name: "P", videoIds: [] }])[0]?.isPublic).toBe(false);
    expect(normalizePlaylists([{ id: "p", name: "P", videoIds: [], isPublic: true }])[0]?.isPublic).toBe(true);
    expect(create("Private by default")).toMatchObject({ ok: true, playlist: { isPublic: false } });
  });

  it("builds the public share path from the playlist id", () => {
    expect(videoPlaylistSharePath("pl_abc")).toBe("/videos/playlists/pl_abc");
  });
});

describe("pre-made playlists", () => {
  const names = () => PREMADE_PLAYLISTS.map((playlist) => playlist.name);

  it("has a Greatest playlist for PF, LD, Policy and College only, named from the library's own labels", () => {
    const divisions = PREMADE_PLAYLISTS.filter((playlist) => playlist.kind === "division");
    expect(divisions.map((playlist) => playlist.name)).toEqual([
      "Greatest PF",
      "Greatest LD",
      "Greatest Policy",
      "Greatest College",
    ]);
    for (const playlist of divisions) {
      expect(playlist.name).toBe(`Greatest ${DEBATE_STYLE_LABELS[playlist.style!]}`);
    }
  });

  it("no longer offers Worlds, Atlantic, Parliamentary, Congress or Misc", () => {
    for (const removed of ["Worlds", "Atlantic", "Parliamentary", "Congress", "Misc"]) {
      expect(names()).not.toContain(`Greatest ${removed}`);
    }
    for (const id of ["greatest-worlds", "greatest-atlantic", "greatest-parliamentary", "greatest-congress"]) {
      expect(findPremadePlaylist(id)).toBeUndefined();
    }
  });

  it("lists the division playlists, then every Top 10 lecture playlist, then Greatest of All Time 300 last", () => {
    expect(names().slice(0, 4)).toEqual(["Greatest PF", "Greatest LD", "Greatest Policy", "Greatest College"]);
    expect(names().slice(4, -1)).toEqual(
      TOP_LECTURE_CATEGORIES.map(({ label }) => {
        const title = /lectures$/i.test(label) ? label : `${label} Lectures`;
        return `Top 10 ${title}`;
      }),
    );
    expect(names().at(-1)).toBe("Greatest of All Time 300");
    expect(PREMADE_PLAYLISTS[PREMADE_PLAYLISTS.length - 1]!.id).toBe(GREATEST_OF_ALL_TIME_ID);
  });

  it("has unique, stable, url-safe ids", () => {
    const ids = PREMADE_PLAYLISTS.map((playlist) => playlist.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain("greatest-pf");
    expect(ids).toContain("top-10-negative-strategy-lectures");
    for (const id of ids) expect(id).toMatch(/^[a-z0-9-]+$/);
  });

  it("is found by id, and not by anything else", () => {
    expect(findPremadePlaylist("greatest-policy")?.name).toBe("Greatest Policy");
    expect(findPremadePlaylist("favorites")).toBeUndefined();
    expect(findPremadePlaylist(null)).toBeUndefined();
  });

  it("is read-only: videos cannot be added to any of them", () => {
    for (const playlist of PREMADE_PLAYLISTS) {
      expect(setVideoInPlaylist(playlist.id, "vid1", true, AT)).toMatchObject({ ok: false });
    }
    expect(listUserPlaylists()).toEqual([]);
  });

  it("reserves every pre-made name, so a user playlist can't collide with one", () => {
    for (const name of names()) {
      expect(validatePlaylistName(name.toUpperCase(), [])).toMatchObject({ ok: false });
    }
  });

  it("selects as a pre-made playlist", () => {
    expect(resolvePlaylistSelection("greatest-pf", [])).toMatchObject({ kind: "premade", name: "Greatest PF" });
    expect(resolvePlaylistSelection(GREATEST_OF_ALL_TIME_ID, [])).toMatchObject({
      kind: "premade",
      name: "Greatest of All Time 300",
    });
  });

  it("asks the feed for that division's top picks", () => {
    const pf = findPremadePlaylist("greatest-pf")!;
    expect(resolvePlaylistFeed(resolvePlaylistSelection("greatest-pf", []), ["fav"])).toEqual({
      ids: null,
      query: { topPicksOnly: true, style: pf.style },
      limit: null,
    });
  });

  it("uses a curated id list instead of the query when one is configured", () => {
    const [curated] = buildPremadePlaylists({ "greatest-pf": ["a", "b"] });
    expect(curated).toMatchObject({ id: "greatest-pf", videoIds: ["a", "b"] });
    const selection = { kind: "premade" as const, id: curated!.id, name: curated!.name, premade: curated! };
    expect(resolvePlaylistFeed(selection, [])).toEqual({ ids: ["a", "b"], query: null, limit: null });
  });
});

describe("Top 10 lecture-category playlists", () => {
  const lecturePlaylists = () => PREMADE_PLAYLISTS.filter((playlist) => playlist.kind === "lecture-category");

  it("covers every classifier shelf except Miscellaneous", async () => {
    const { LECTURE_CATEGORIES, MISCELLANEOUS_CATEGORY } = await import("../src/data/lecture-classifier");
    const expected = LECTURE_CATEGORIES.filter((label) => label !== MISCELLANEOUS_CATEGORY);
    expect(TOP_LECTURE_CATEGORIES.map((category) => category.label).sort()).toEqual([...expected].sort());
    expect(lecturePlaylists()).toHaveLength(expected.length);
    // Original five keep their ids at the front of the menu.
    expect(TOP_LECTURE_CATEGORIES.slice(0, 5).map((category) => category.label)).toEqual([
      "NSDA Speech",
      "Novice & Introductory",
      "Negative Strategy",
      "Documentaries & Culture",
      "Topic Lectures",
    ]);
  });

  it("points at categories the library knows, by the slug the lecture pages use", () => {
    for (const { label, key } of TOP_LECTURE_CATEGORIES) {
      expect(normalizeCategoryKey(label)).toBe(key);
      expect(KNOWN_LECTURE_CATEGORY_KEYS).toContain(key);
    }
  });

  it("lists each category's 10 most viewed lectures, ordered by views", () => {
    for (const playlist of lecturePlaylists()) {
      const feed = resolvePlaylistFeed(resolvePlaylistSelection(playlist.id, []), ["fav"]);
      expect(feed).toEqual({
        ids: null,
        query: { source: "lecture", categoryKey: playlist.categoryKey, sort: "Views" },
        limit: 10,
      });
    }
  });

  it("is not counted against the 50-playlist limit", () => {
    for (let n = 0; n < MAX_USER_PLAYLISTS; n += 1) create(`Mine ${n}`);
    expect(isAtPlaylistLimit()).toBe(true);
    expect(listUserPlaylists()).toHaveLength(MAX_USER_PLAYLISTS);
    expect(create("One too many")).toMatchObject({ ok: false, error: PLAYLIST_LIMIT_MESSAGE });
  });

  it("caps a curated list at 10 as well", () => {
    const ids = Array.from({ length: 12 }, (_, n) => `v${n}`);
    const playlist = buildPremadePlaylists({ "top-10-topic-lectures": ids }).find(
      (entry) => entry.name === "Top 10 Topic Lectures",
    )!;
    const feed = resolvePlaylistFeed({ kind: "premade", id: playlist.id, name: playlist.name, premade: playlist }, []);
    expect(feed.ids).toEqual(ids.slice(0, 10));
  });
});

describe("Greatest of All Time 300", () => {
  it("is the last pre-made playlist and lists every top pick by views, up to 300", () => {
    const playlist = PREMADE_PLAYLISTS[PREMADE_PLAYLISTS.length - 1]!;
    expect(playlist).toMatchObject({ id: GREATEST_OF_ALL_TIME_ID, name: "Greatest of All Time 300", kind: "all-time" });
    expect(GREATEST_OF_ALL_TIME_LIMIT).toBe(300);
    expect(resolvePlaylistFeed(resolvePlaylistSelection(GREATEST_OF_ALL_TIME_ID, []), ["fav"])).toEqual({
      ids: null,
      query: { topPicksOnly: true, sort: "Views" },
      limit: 300,
    });
  });

  it("caps a curated list at 300", () => {
    const ids = Array.from({ length: 320 }, (_, n) => `v${n}`);
    const playlist = buildPremadePlaylists({ [GREATEST_OF_ALL_TIME_ID]: ids }).find(
      (entry) => entry.id === GREATEST_OF_ALL_TIME_ID,
    )!;
    const feed = resolvePlaylistFeed({ kind: "premade", id: playlist.id, name: playlist.name, premade: playlist }, []);
    expect(feed.ids).toHaveLength(300);
    expect(feed.ids?.[0]).toBe("v0");
  });
});

describe("a stored selection of a removed pre-made playlist", () => {
  it.each(["greatest-worlds", "greatest-atlantic", "greatest-parliamentary", "greatest-congress"])(
    "falls back to Favorites for %s",
    (id) => {
      expect(resolvePlaylistSelection(id, [])).toMatchObject({ kind: "favorites", id: FAVORITES_PLAYLIST_ID });
      localStorage.setItem(VIDEO_SELECTED_PLAYLIST_KEY, id);
      const selection = resolvePlaylistSelection(readSelectedPlaylistId(), listUserPlaylists());
      expect(selection).toMatchObject({ kind: "favorites", name: "Favorites" });
      expect(resolvePlaylistFeed(selection, ["fav"])).toEqual({ ids: ["fav"], query: null, limit: null });
    },
  );
});

describe("what each selection feeds the library", () => {
  it("lists a user playlist by its own videos, not the favourites", () => {
    create("Mine");
    setVideoInPlaylist("pl_0", "vid1", true, AT);
    const selection = resolvePlaylistSelection("pl_0", listUserPlaylists());
    expect(selection).toMatchObject({ kind: "user", name: "Mine" });
    expect(resolvePlaylistFeed(selection, ["fav"])).toEqual({ ids: ["vid1"], query: null, limit: null });
  });
});
