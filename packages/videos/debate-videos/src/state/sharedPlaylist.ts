/**
 * @fileoverview Reading a shared video playlist (`/videos/playlists/<id>`)
 * from the browser.
 *
 * The web app renders that page on the server straight from D1. A host
 * without the Worker (the browser extension, the native wrapper) has only
 * the API, so it asks `GET /api/video-playlists/<id>` for the same snapshot
 * and `GET /api/videos?ids=…` for the titles. Both hosts then render
 * `SharedPlaylistView`, so the page reads the same everywhere.
 */

/** The public fields of a shared playlist, as `GET /api/video-playlists/<id>` returns them. */
export interface SharedPlaylist {
  id: string;
  name: string;
  /** Video ids in playlist order. */
  videoIds: string[];
  isPublic: boolean;
  /** The owner's display name, when they have one. */
  ownerName: string | null;
}

/** What the API says the viewer may do with the playlist. */
export interface SharedPlaylistViewer {
  signedIn: boolean;
  isOwner: boolean;
}

/** One playlist entry the library still has. */
export interface SharedPlaylistVideo {
  id: string;
  title: string;
}

/** Result of {@link fetchSharedPlaylist}. */
export type SharedPlaylistResult =
  | { status: "ok"; playlist: SharedPlaylist; viewer: SharedPlaylistViewer }
  /** No such playlist, or a private one the viewer doesn't own (the API answers 404 to both). */
  | { status: "not-found" }
  /** Network failure, a server error or a malformed answer. */
  | { status: "error" };

/** Same shape the API route accepts; anything else can't exist, so it isn't fetched. */
const PLAYLIST_ID = /^pl_[a-zA-Z0-9]+$/;

/** `/api/videos?ids=` page size; matches the route's own limit. */
const VIDEO_PAGE = 100;

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** `true` for an id the share API could know; guards the fetch and the route. */
export function isSharedPlaylistId(id: string | null | undefined): id is string {
  return typeof id === "string" && PLAYLIST_ID.test(id);
}

/** Validates the API body; `null` when it isn't a playlist. */
export function parseSharedPlaylistBody(body: unknown): { playlist: SharedPlaylist; viewer: SharedPlaylistViewer } | null {
  if (!body || typeof body !== "object") return null;
  const raw = body as { playlist?: unknown; viewer?: unknown };
  const playlist = raw.playlist as Record<string, unknown> | null | undefined;
  if (!playlist || typeof playlist !== "object") return null;
  if (typeof playlist.id !== "string" || typeof playlist.name !== "string") return null;
  if (!Array.isArray(playlist.videoIds)) return null;
  const viewer = (raw.viewer ?? {}) as Record<string, unknown>;
  return {
    playlist: {
      id: playlist.id,
      name: playlist.name,
      videoIds: playlist.videoIds.filter((id): id is string => typeof id === "string" && id.length > 0),
      isPublic: playlist.isPublic === true,
      ownerName: typeof playlist.ownerName === "string" && playlist.ownerName.trim() ? playlist.ownerName : null,
    },
    viewer: { signedIn: viewer.signedIn === true, isOwner: viewer.isOwner === true },
  };
}

/**
 * Loads one shared playlist with the viewer's session cookie.
 *
 * @param id - The playlist id from the URL.
 * @param fetchImpl - Injected for tests; defaults to the global `fetch`.
 */
export async function fetchSharedPlaylist(id: string, fetchImpl: FetchLike = fetch): Promise<SharedPlaylistResult> {
  if (!isSharedPlaylistId(id)) return { status: "not-found" };
  let response: Response;
  try {
    response = await fetchImpl(`/api/video-playlists/${encodeURIComponent(id)}`, { credentials: "include" });
  } catch {
    return { status: "error" };
  }
  if (response.status === 404) return { status: "not-found" };
  if (!response.ok) return { status: "error" };
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    return { status: "error" };
  }
  const parsed = parseSharedPlaylistBody(body);
  return parsed ? { status: "ok", ...parsed } : { status: "error" };
}

/**
 * Titles for a playlist's videos, in playlist order. Ids the library no
 * longer has are dropped; a title-less row shows its id.
 *
 * @throws When a page of `/api/videos` fails, so the caller can say so.
 */
export async function fetchSharedPlaylistVideos(
  videoIds: readonly string[],
  fetchImpl: FetchLike = fetch,
): Promise<SharedPlaylistVideo[]> {
  const byId = new Map<string, SharedPlaylistVideo>();
  for (let offset = 0; offset < videoIds.length; offset += VIDEO_PAGE) {
    const chunk = videoIds.slice(offset, offset + VIDEO_PAGE);
    const response = await fetchImpl(
      `/api/videos?ids=${encodeURIComponent(chunk.join(","))}&limit=${chunk.length}&offset=0`,
    );
    if (!response.ok) throw new Error("Failed to load videos");
    const body = (await response.json()) as { videos?: Array<{ id?: unknown; title?: unknown }> };
    for (const row of body.videos ?? []) {
      if (typeof row.id === "string" && row.id) {
        byId.set(row.id, {
          id: row.id,
          title: typeof row.title === "string" && row.title.trim() ? row.title : row.id,
        });
      }
    }
  }
  return videoIds.map((id) => byId.get(id)).filter((video): video is SharedPlaylistVideo => !!video);
}
