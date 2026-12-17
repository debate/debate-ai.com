/**
 * @fileoverview Which practice drills a video opens up.
 *
 * The practice drills tied to videos are Rebuttal Playlists
 * (`@debate-ai/practice-rounds`' `rebuttal-playlists/`): each playlist is a
 * curated list of round videos, and a student redoes one side's last rebuttal
 * of a round on its video page. `findPlaylistVideo` only accepts a drill for a
 * video that is in a playlist, so a drill is "from" a video exactly when the
 * video's YouTube id is in some playlist. The playlists are static, so a drill
 * is new in the digest when its video is.
 */

import type { RebuttalPlaylist } from "@debate-ai/practice-rounds/src/rebuttal-playlists/types";
import type { DigestDrillCandidate, DigestVideoCandidate } from "./types";

/** Where drills are started: the Rebuttal Playlists panel of the practice page. */
export const DRILLS_PATH = "/practice/debates";

/** One drill per (playlist, video) pair among `videos`; a video in two playlists gives two. */
export function drillsForVideos(
  videos: readonly DigestVideoCandidate[],
  playlists: readonly Pick<RebuttalPlaylist, "id" | "title" | "videos">[],
): DigestDrillCandidate[] {
  const byId = new Map(videos.map((video) => [video.videoId, video]));
  const out: DigestDrillCandidate[] = [];
  for (const playlist of playlists) {
    for (const entry of playlist.videos) {
      const video = byId.get(entry.videoId);
      if (!video) continue;
      out.push({
        key: `${playlist.id}:${video.videoId}`,
        title: `Redo the last rebuttal: ${video.title}`,
        path: DRILLS_PATH,
        sortMs: video.publishedMs,
        detail: `${playlist.title} · Rebuttal Playlists`,
      });
    }
  }
  return out;
}
