import { NextRequest, NextResponse } from "next/server";
import { withRouteErrors } from "@/lib/api/route-errors";
import { getUserId, getUserIdOrUnavailable } from "@/lib/auth/session";
import { getDBFromContext } from "@/lib/database/context";
import {
  PlaylistIdTakenError,
  deleteSharedPlaylist,
  normalizeSharedPlaylistName,
  normalizeVideoIds,
  resolvePlaylistAccess,
  upsertSharedPlaylist,
} from "@/lib/video-playlists/queries";
import { moderatePlaylistName, playlistNameModerator } from "@/lib/video-playlists/moderate-name";

/**
 * One shareable video playlist (`/videos/playlists/<id>`).
 *
 * GET — public once the owner made it public (after LLM name approval);
 *   before that it answers 404 to everyone but the owner, like org pages.
 * PUT { name, videoIds, isPublic? } — owner only. Upserts the share snapshot.
 *   Setting or keeping `isPublic: true` re-runs the name check; a rejected
 *   name answers 400 and leaves the playlist private. AI outage → 503.
 * DELETE — owner only; removes the share snapshot (local playlist may remain).
 *
 * PUT and DELETE answer `503 busy` (not 401) and change nothing when the
 * session lookup fails. GET stays public: a failed lookup reads as a guest.
 */

type Context = { params: Promise<{ id: string }> };

const PLAYLIST_ID = /^pl_[a-zA-Z0-9]+$/;

function publicPlaylistBody(playlist: {
  id: string;
  name: string;
  videoIds: string[];
  isPublic: boolean;
  ownerName: string | null;
  createdAt: number;
  updatedAt: number;
}) {
  return {
    id: playlist.id,
    name: playlist.name,
    videoIds: playlist.videoIds,
    isPublic: playlist.isPublic,
    ownerName: playlist.ownerName,
    createdAt: playlist.createdAt,
    updatedAt: playlist.updatedAt,
  };
}

export const GET = withRouteErrors("GET /api/video-playlists/[id]", async (_req: NextRequest, context: Context) => {
  const { id } = await context.params;
  if (!PLAYLIST_ID.test(id)) return NextResponse.json({ error: "No such playlist." }, { status: 404 });

  const db = await getDBFromContext();
  const userId = await getUserId().catch(() => null);
  const access = await resolvePlaylistAccess(db, id, userId);
  if (!access) return NextResponse.json({ error: "No such playlist." }, { status: 404 });

  return NextResponse.json({
    playlist: publicPlaylistBody(access.playlist),
    viewer: { signedIn: !!userId, isOwner: access.isOwner, canEdit: access.canEdit },
  });
});

export const PUT = withRouteErrors("PUT /api/video-playlists/[id]", async (req: NextRequest, context: Context) => {
  const { id } = await context.params;
  if (!PLAYLIST_ID.test(id)) return NextResponse.json({ error: "No such playlist." }, { status: 404 });

  const userId = await getUserIdOrUnavailable();
  if (!userId) return NextResponse.json({ error: "Sign in to share a playlist." }, { status: 401 });

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  const raw = (body ?? {}) as Record<string, unknown>;

  const name = normalizeSharedPlaylistName(raw.name);
  if (!name.ok) return NextResponse.json({ error: name.error }, { status: 400 });
  const videoIds = normalizeVideoIds(raw.videoIds ?? []);
  if (!videoIds.ok) return NextResponse.json({ error: videoIds.error }, { status: 400 });
  if (raw.isPublic !== undefined && typeof raw.isPublic !== "boolean") {
    return NextResponse.json({ error: "isPublic must be true or false." }, { status: 400 });
  }

  const db = await getDBFromContext();
  const existing = await resolvePlaylistAccess(db, id, userId);
  if (existing && !existing.isOwner) {
    return NextResponse.json({ error: "No such playlist." }, { status: 404 });
  }

  const wantPublic = raw.isPublic === true;
  // Going or staying public always re-checks the name (covers renames while public).
  if (wantPublic) {
    const moderation = await moderatePlaylistName(name.name, playlistNameModerator(req));
    if ("unavailable" in moderation && moderation.unavailable) {
      return NextResponse.json({ error: moderation.reason }, { status: 503 });
    }
    if (!moderation.ok) {
      // Fail closed: never publish; if it was already public, pull it private.
      if (existing?.playlist.isPublic) {
        const demoted = await upsertSharedPlaylist(db, {
          id,
          userId,
          name: name.name,
          videoIds: videoIds.videoIds,
          isPublic: false,
        });
        return NextResponse.json(
          {
            error: moderation.reason,
            code: "name_rejected",
            playlist: publicPlaylistBody(demoted),
          },
          { status: 400 },
        );
      }
      return NextResponse.json({ error: moderation.reason, code: "name_rejected" }, { status: 400 });
    }
  }

  try {
    const playlist = await upsertSharedPlaylist(db, {
      id,
      userId,
      name: name.name,
      videoIds: videoIds.videoIds,
      isPublic: wantPublic,
    });
    return NextResponse.json({ playlist: publicPlaylistBody(playlist) });
  } catch (error) {
    if (error instanceof PlaylistIdTakenError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    throw error;
  }
});

export const DELETE = withRouteErrors("DELETE /api/video-playlists/[id]", async (_req: NextRequest, context: Context) => {
  const { id } = await context.params;
  if (!PLAYLIST_ID.test(id)) return NextResponse.json({ error: "No such playlist." }, { status: 404 });

  const userId = await getUserIdOrUnavailable();
  if (!userId) return NextResponse.json({ error: "Sign in to delete a shared playlist." }, { status: 401 });

  const db = await getDBFromContext();
  const access = await resolvePlaylistAccess(db, id, userId);
  if (!access) return NextResponse.json({ error: "No such playlist." }, { status: 404 });
  if (!access.isOwner) return NextResponse.json({ error: "No such playlist." }, { status: 404 });

  await deleteSharedPlaylist(db, id, userId);
  return NextResponse.json({ ok: true });
});
