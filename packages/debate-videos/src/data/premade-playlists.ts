/**
 * @fileoverview The pre-made "Greatest …" playlists, one per division.
 *
 * These are read-only: a user cannot rename or delete them, cannot add their
 * own videos to them, and they do not count toward the 50-playlist limit.
 *
 * **How they are populated.** A pre-made playlist stores no video ids. Its
 * membership is a *query over the library*: the Greatest of All-Time top picks
 * (the `isTopPick` flag the library already carries — the same set that backs
 * `/videos/goat`) whose debate style is the division's. That is the same
 * `topPicksOnly` + `style` filter `useVideoFeed` already sends to `/api/videos`
 * (or answers from the cached index), so it is deterministic, costs no new
 * endpoint or table, and grows as videos are marked top picks.
 *
 * **Curating one by hand.** Give an entry `videoIds` and that exact list wins
 * over the query (the feed is then an id allow-list, like My Favorites). Edit
 * {@link PREMADE_PLAYLIST_CURATED_IDS} below to ship a hand-picked list for a
 * division without touching any other code.
 *
 * **Limits.** A division with no top picks yet lists nothing (the page says
 * so); the order follows the page's sort (recency by default, or views).
 *
 * @module data/premade-playlists
 */

import { DEBATE_STYLE_LABELS, DEBATE_STYLE_ORDER, type DebateStyle } from "../types/videos";

/** One read-only, pre-made playlist. */
export interface PremadePlaylist {
  /** Stable id, e.g. `greatest-pf`; also the value stored as the selection. */
  id: string;
  /** Display name, e.g. `Greatest PF`. */
  name: string;
  /** The division's numeric debate style. */
  style: DebateStyle;
  /** The division's label as the rest of the library shows it. */
  division: string;
  /** Hand-picked video ids that replace the top-pick query, when set. */
  videoIds?: readonly string[];
}

/**
 * Hand-picked lists, keyed by {@link PremadePlaylist.id}. Empty by default:
 * every division uses the top-pick query until someone curates it here.
 *
 * @example
 * ```ts
 * { "greatest-pf": ["abc123XYZ00", "def456UVW11"] }
 * ```
 */
export const PREMADE_PLAYLIST_CURATED_IDS: Readonly<Record<string, readonly string[]>> = {};

/** Divisions that get a "Greatest" playlist: every style but the catch-all Misc. */
const PREMADE_DIVISIONS: readonly DebateStyle[] = DEBATE_STYLE_ORDER.filter((style) => style !== 7);

/**
 * Builds the playlist list from the library's own division labels and order,
 * so a division added to `DEBATE_STYLE_LABELS` gets a playlist and the wording
 * never drifts from the filters and badges elsewhere.
 */
export function buildPremadePlaylists(
  curated: Readonly<Record<string, readonly string[]>> = PREMADE_PLAYLIST_CURATED_IDS,
): PremadePlaylist[] {
  return PREMADE_DIVISIONS.map((style) => {
    const division = DEBATE_STYLE_LABELS[style];
    const id = `greatest-${division.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
    const videoIds = curated[id];
    return {
      id,
      name: `Greatest ${division}`,
      style,
      division,
      ...(videoIds ? { videoIds } : {}),
    };
  });
}

/** Every pre-made playlist, in the order the division menus list them. */
export const PREMADE_PLAYLISTS: readonly PremadePlaylist[] = buildPremadePlaylists();

/** Looks a pre-made playlist up by id. */
export function findPremadePlaylist(id: string | null | undefined): PremadePlaylist | undefined {
  return id ? PREMADE_PLAYLISTS.find((playlist) => playlist.id === id) : undefined;
}

/** The name of every pre-made playlist, lower-cased, for name collisions. */
export function premadePlaylistNames(): string[] {
  return PREMADE_PLAYLISTS.map((playlist) => playlist.name.toLowerCase());
}
