// @vitest-environment jsdom
/**
 * @fileoverview `/videos/favorites?playlist=<id>` — the link that opens one
 * playlist on My Playlists, private ones included. Pins how a query value
 * resolves to a playlist and that the page applies it on My Playlists, waits
 * for a playlist that has not synced to this device yet, gives up on one that
 * never arrives once the account pull has finished (with a status note), and
 * writes later dropdown picks back into the URL so a reload restores them.
 */

import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  FAVORITES_PLAYLIST_ID,
  PLAYLIST_QUERY_PARAM,
  playlistIdFromQuery,
  videoPlaylistLibraryPath,
  type VideoPlaylist,
} from "../src/state/videoPlaylists";
import { PREMADE_PLAYLISTS } from "../src/data/premade-playlists";
import {
  usePlaylistFromQuery,
  type PlaylistFromQueryOptions,
  type PlaylistLinkState,
} from "../src/hooks/usePlaylistFromQuery";
import { combineToolRecordPullStatuses } from "../src/hooks/useToolRecordPullStatus";
import { PlaylistLinkNote, playlistLinkNoteText } from "../src/components/videos/playlists/PlaylistLinkNote";
import { click, flush, mount, type Mounted } from "./helpers/mount";

const EPOCH = new Date(0).toISOString();

function playlist(id: string, name = id): VideoPlaylist {
  return { id, name, videoIds: [], createdAt: EPOCH, updatedAt: EPOCH };
}

const MINE = [playlist("pl_private", "Aff cases"), playlist("pl/odd id&x", "Odd")];
const PREMADE_ID = PREMADE_PLAYLISTS[0]!.id;

describe("videoPlaylistLibraryPath", () => {
  it("links My Playlists with the playlist in the query", () => {
    expect(videoPlaylistLibraryPath("pl_private")).toBe(`/videos/favorites?${PLAYLIST_QUERY_PARAM}=pl_private`);
  });

  it("encodes ids so they round-trip through URLSearchParams", () => {
    const path = videoPlaylistLibraryPath("pl/odd id&x");
    expect(path).toBe("/videos/favorites?playlist=pl%2Fodd%20id%26x");
    const raw = new URL(path, "https://example.test").searchParams.get(PLAYLIST_QUERY_PARAM);
    expect(playlistIdFromQuery(raw, MINE)).toBe("pl/odd id&x");
  });
});

describe("playlistIdFromQuery", () => {
  it("resolves the user's own playlist, a pre-made one and Favorites", () => {
    expect(playlistIdFromQuery("pl_private", MINE)).toBe("pl_private");
    expect(playlistIdFromQuery(PREMADE_ID, [])).toBe(PREMADE_ID);
    expect(playlistIdFromQuery(FAVORITES_PLAYLIST_ID, [])).toBe(FAVORITES_PLAYLIST_ID);
  });

  it("trims surrounding whitespace", () => {
    expect(playlistIdFromQuery("  pl_private ", MINE)).toBe("pl_private");
  });

  it("returns null rather than falling back to Favorites for an unknown id", () => {
    expect(playlistIdFromQuery("pl_elsewhere", MINE)).toBeNull();
  });

  it("returns null for a missing, blank or oversized value", () => {
    expect(playlistIdFromQuery(null, MINE)).toBeNull();
    expect(playlistIdFromQuery(undefined, MINE)).toBeNull();
    expect(playlistIdFromQuery("   ", MINE)).toBeNull();
    expect(playlistIdFromQuery("x".repeat(201), [playlist("x".repeat(201))])).toBeNull();
  });
});

describe("usePlaylistFromQuery", () => {
  let mounted: Mounted | null = null;

  afterEach(async () => {
    await mounted?.unmount();
    mounted = null;
  });

  let latest: PlaylistLinkState | null = null;

  function Probe(props: PlaylistFromQueryOptions) {
    latest = usePlaylistFromQuery(props);
    return null;
  }

  function options(overrides: Partial<PlaylistFromQueryOptions> = {}): PlaylistFromQueryOptions {
    return {
      raw: "pl_private",
      enabled: true,
      selectedId: FAVORITES_PLAYLIST_ID,
      userPlaylists: MINE,
      select: vi.fn(),
      writeUrl: vi.fn(),
      ...overrides,
    };
  }

  it("selects the linked playlist and leaves the URL alone when it already matches after select", async () => {
    const opts = options();
    mounted = await mount(<Probe {...opts} />);
    expect(opts.select).toHaveBeenCalledExactlyOnceWith("pl_private");
    expect(opts.writeUrl).not.toHaveBeenCalled();
  });

  it("does not rewrite the URL when the linked playlist is already selected", async () => {
    const opts = options({ selectedId: "pl_private" });
    mounted = await mount(<Probe {...opts} />);
    expect(opts.select).not.toHaveBeenCalled();
    expect(opts.writeUrl).not.toHaveBeenCalled();
  });

  it("applies a link once, so later re-renders leave the user's pick alone until it changes", async () => {
    const opts = options();
    mounted = await mount(<Probe {...opts} />);
    await mounted.rerender(<Probe {...opts} userPlaylists={[...MINE]} />);
    expect(opts.select).toHaveBeenCalledOnce();
  });

  it("does nothing off My Playlists, then applies once the page becomes My Playlists", async () => {
    const opts = options({ enabled: false });
    mounted = await mount(<Probe {...opts} />);
    expect(opts.select).not.toHaveBeenCalled();
    await mounted.rerender(<Probe {...opts} enabled />);
    expect(opts.select).toHaveBeenCalledExactlyOnceWith("pl_private");
  });

  it("waits for a playlist that has not synced yet, and keeps the parameter meanwhile", async () => {
    const opts = options({ raw: "pl_new", userPlaylists: MINE });
    mounted = await mount(<Probe {...opts} />);
    expect(opts.select).not.toHaveBeenCalled();
    expect(opts.writeUrl).not.toHaveBeenCalled();

    await mounted.rerender(<Probe {...opts} userPlaylists={[...MINE, playlist("pl_new")]} />);
    expect(opts.select).toHaveBeenCalledExactlyOnceWith("pl_new");
    expect(opts.writeUrl).not.toHaveBeenCalled();
  });

  it("writes the current selection when the URL has no playlist parameter", async () => {
    const opts = options({ raw: null, selectedId: "pl_private" });
    mounted = await mount(<Probe {...opts} />);
    expect(opts.select).not.toHaveBeenCalled();
    expect(opts.writeUrl).toHaveBeenCalledExactlyOnceWith("pl_private");
  });

  it("writes a later dropdown pick into the URL after the link has been applied", async () => {
    const opts = options({ selectedId: "pl_private" });
    mounted = await mount(<Probe {...opts} />);
    expect(opts.writeUrl).not.toHaveBeenCalled();

    await mounted.rerender(<Probe {...opts} selectedId={PREMADE_ID} />);
    expect(opts.select).not.toHaveBeenCalled();
    expect(opts.writeUrl).toHaveBeenCalledExactlyOnceWith(PREMADE_ID);
  });

  it("applies a second, different link", async () => {
    const opts = options({ selectedId: "pl_private" });
    mounted = await mount(<Probe {...opts} />);
    await mounted.rerender(<Probe {...opts} raw={PREMADE_ID} />);
    expect(opts.select).toHaveBeenCalledExactlyOnceWith(PREMADE_ID);
  });

  describe("a link that never arrives", () => {
    it("keeps waiting while the account pull is pending, and says so", async () => {
      const opts = options({ raw: "pl_gone", pullStatus: "pending" });
      mounted = await mount(<Probe {...opts} />);
      expect(opts.select).not.toHaveBeenCalled();
      expect(opts.writeUrl).not.toHaveBeenCalled();
      expect(latest).toMatchObject({ pendingId: "pl_gone", missingId: null });
    });

    it("gives up once the account was read: reports it and puts the shown playlist back in the URL", async () => {
      const opts = options({ raw: " pl_gone ", pullStatus: "checked" });
      mounted = await mount(<Probe {...opts} />);
      expect(opts.select).not.toHaveBeenCalled();
      expect(opts.writeUrl).toHaveBeenCalledExactlyOnceWith(FAVORITES_PLAYLIST_ID);
      expect(latest).toMatchObject({ pendingId: null, missingId: "pl_gone", missingChecked: true });
    });

    it("gives up when the account couldn't be read, and says which", async () => {
      const opts = options({ raw: "pl_gone", pullStatus: "unchecked" });
      mounted = await mount(<Probe {...opts} />);
      expect(latest).toMatchObject({ missingId: "pl_gone", missingChecked: false });
    });

    it("gives up when a pending pull finishes without the playlist", async () => {
      const opts = options({ raw: "pl_gone", pullStatus: "pending" });
      mounted = await mount(<Probe {...opts} />);
      await mounted.rerender(<Probe {...opts} pullStatus="checked" />);
      expect(opts.select).not.toHaveBeenCalled();
      expect(opts.writeUrl).toHaveBeenCalledExactlyOnceWith(FAVORITES_PLAYLIST_ID);
      expect(latest).toMatchObject({ pendingId: null, missingId: "pl_gone" });
    });

    it("opens a playlist that arrives with the pull, with no note", async () => {
      const opts = options({ raw: "pl_new", pullStatus: "pending" });
      mounted = await mount(<Probe {...opts} />);
      await mounted.rerender(
        <Probe {...opts} pullStatus="checked" userPlaylists={[...MINE, playlist("pl_new")]} />,
      );
      expect(opts.select).toHaveBeenCalledExactlyOnceWith("pl_new");
      expect(latest).toMatchObject({ pendingId: null, missingId: null });
    });

    it("drops the note when dismissed", async () => {
      const opts = options({ raw: "pl_gone", pullStatus: "checked" });
      mounted = await mount(<Probe {...opts} />);
      await flush(() => latest!.dismissMissing());
      expect(latest!.missingId).toBeNull();
    });

    it("drops the note when another playlist is picked", async () => {
      const opts = options({ raw: "pl_gone", pullStatus: "checked" });
      mounted = await mount(<Probe {...opts} />);
      await mounted.rerender(<Probe {...opts} raw={FAVORITES_PLAYLIST_ID} />);
      expect(latest!.missingId).toBe("pl_gone");
      await mounted.rerender(<Probe {...opts} raw={FAVORITES_PLAYLIST_ID} selectedId="pl_private" />);
      expect(latest!.missingId).toBeNull();
    });

    it("drops the note when a later link opens", async () => {
      const opts = options({ raw: "pl_gone", pullStatus: "checked" });
      mounted = await mount(<Probe {...opts} />);
      await mounted.rerender(<Probe {...opts} raw="pl_private" />);
      expect(opts.select).toHaveBeenCalledExactlyOnceWith("pl_private");
      expect(latest!.missingId).toBeNull();
    });

    describe("arrives late", () => {
      it("opens it while its note shows, and clears the note", async () => {
        const opts = options({ raw: "pl_late", pullStatus: "checked" });
        mounted = await mount(<Probe {...opts} />);
        expect(latest!.missingId).toBe("pl_late");
        // The hook wrote the shown playlist back; the page now links that.
        await mounted.rerender(<Probe {...opts} raw={FAVORITES_PLAYLIST_ID} />);
        expect(opts.select).not.toHaveBeenCalled();

        await mounted.rerender(
          <Probe {...opts} raw={FAVORITES_PLAYLIST_ID} userPlaylists={[...MINE, playlist("pl_late")]} />,
        );
        expect(opts.select).toHaveBeenCalledExactlyOnceWith("pl_late");
        expect(latest!.missingId).toBeNull();

        // Once the page shows it, the URL follows.
        vi.mocked(opts.writeUrl).mockClear();
        await mounted.rerender(
          <Probe
            {...opts}
            raw={FAVORITES_PLAYLIST_ID}
            selectedId="pl_late"
            userPlaylists={[...MINE, playlist("pl_late")]}
          />,
        );
        expect(opts.writeUrl).toHaveBeenCalledExactlyOnceWith("pl_late");
        expect(opts.select).toHaveBeenCalledOnce();
        expect(latest!.missingId).toBeNull();
      });

      it("opens a followed channel that arrives late", async () => {
        const opts = options({ raw: "ch_late", pullStatus: "unchecked" });
        mounted = await mount(<Probe {...opts} />);
        expect(latest!.missingId).toBe("ch_late");
        await mounted.rerender(
          <Probe {...opts} followedChannels={[{ id: "ch_late", name: "Late", followedAt: EPOCH }]} />,
        );
        expect(opts.select).toHaveBeenCalledExactlyOnceWith("ch_late");
        expect(latest!.missingId).toBeNull();
      });

      it("keeps the note when some other playlist arrives", async () => {
        const opts = options({ raw: "pl_late", pullStatus: "checked" });
        mounted = await mount(<Probe {...opts} />);
        await mounted.rerender(<Probe {...opts} userPlaylists={[...MINE, playlist("pl_other")]} />);
        expect(opts.select).not.toHaveBeenCalled();
        expect(latest!.missingId).toBe("pl_late");
      });

      it("does nothing once the note was dismissed", async () => {
        const opts = options({ raw: "pl_late", pullStatus: "checked" });
        mounted = await mount(<Probe {...opts} />);
        await flush(() => latest!.dismissMissing());
        await mounted.rerender(<Probe {...opts} userPlaylists={[...MINE, playlist("pl_late")]} />);
        expect(opts.select).not.toHaveBeenCalled();
        expect(latest!.missingId).toBeNull();
      });

      it("does nothing once another playlist was picked", async () => {
        const opts = options({ raw: "pl_late", pullStatus: "checked" });
        mounted = await mount(<Probe {...opts} />);
        await mounted.rerender(<Probe {...opts} raw={FAVORITES_PLAYLIST_ID} />);
        await mounted.rerender(<Probe {...opts} raw={FAVORITES_PLAYLIST_ID} selectedId="pl_private" />);
        await mounted.rerender(
          <Probe
            {...opts}
            raw="pl_private"
            selectedId="pl_private"
            userPlaylists={[...MINE, playlist("pl_late")]}
          />,
        );
        expect(opts.select).not.toHaveBeenCalled();
        expect(latest!.missingId).toBeNull();
      });

      it("does nothing off My Playlists", async () => {
        const opts = options({ raw: "pl_late", pullStatus: "checked" });
        mounted = await mount(<Probe {...opts} />);
        await mounted.rerender(
          <Probe {...opts} enabled={false} userPlaylists={[...MINE, playlist("pl_late")]} />,
        );
        expect(opts.select).not.toHaveBeenCalled();
      });
    });

    it("reports nothing off My Playlists", async () => {
      const opts = options({ raw: "pl_gone", pullStatus: "checked", enabled: false });
      mounted = await mount(<Probe {...opts} />);
      expect(latest).toMatchObject({ pendingId: null, missingId: null });
      expect(opts.writeUrl).not.toHaveBeenCalled();
    });
  });
});

describe("combineToolRecordPullStatuses", () => {
  it("is pending while any collection is, checked only when all are", () => {
    expect(combineToolRecordPullStatuses(["checked", "pending"])).toBe("pending");
    expect(combineToolRecordPullStatuses(["unchecked", "pending"])).toBe("pending");
    expect(combineToolRecordPullStatuses(["checked", "checked"])).toBe("checked");
    expect(combineToolRecordPullStatuses(["checked", "unchecked"])).toBe("unchecked");
    expect(combineToolRecordPullStatuses([])).toBe("unchecked");
  });
});

describe("PlaylistLinkNote", () => {
  let mounted: Mounted | null = null;

  afterEach(async () => {
    await mounted?.unmount();
    mounted = null;
  });

  const idle = { pendingId: null, missingId: null, missingChecked: false, dismissMissing: () => {} };

  it("says nothing when there is no pending or missing link", async () => {
    expect(playlistLinkNoteText(idle)).toBeNull();
    mounted = await mount(<PlaylistLinkNote link={idle} />);
    expect(mounted.container.innerHTML).toBe("");
  });

  it("says it is looking while pending, with no Dismiss", async () => {
    mounted = await mount(<PlaylistLinkNote link={{ ...idle, pendingId: "pl_new" }} />);
    const status = mounted.container.querySelector('[role="status"]');
    expect(status?.textContent).toContain("Looking for the linked playlist in your account");
    expect(mounted.container.querySelector("button")).toBeNull();
  });

  it("words a missing link by whether the account was read", () => {
    expect(playlistLinkNoteText({ ...idle, missingId: "x", missingChecked: true })).toContain(
      "isn't on this device or in your account",
    );
    expect(playlistLinkNoteText({ ...idle, missingId: "x", missingChecked: false })).toContain(
      "your account couldn't be checked",
    );
  });

  it("dismisses a missing link's note", async () => {
    const dismissMissing = vi.fn();
    mounted = await mount(
      <PlaylistLinkNote link={{ ...idle, missingId: "pl_gone", missingChecked: true, dismissMissing }} />,
    );
    const button = mounted.container.querySelector("button");
    expect(button?.textContent).toBe("Dismiss");
    await click(button!);
    expect(dismissMissing).toHaveBeenCalledOnce();
  });
});
