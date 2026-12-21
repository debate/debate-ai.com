/**
 * @fileoverview Reads and writes community ballots on round and redo videos.
 *
 * Votes live on the app DB (they reference `user`). The video row is read
 * from the corpus DB. The public tally is a count of sides; a reason is
 * returned only for the signed-in viewer's own row.
 *
 * @module lib/videos/round-video-votes
 */
import { and, eq, sql } from "drizzle-orm";
import {
  canVoteOnVideo,
  type OwnRoundVote,
  type RoundVideoVoteState,
  type RoundVoteSide,
} from "@debate-ai/videos/src/lib/round-video-vote";
import type { getDBFromContext } from "@/lib/database/context";
import { roundVideoVotes, videos } from "@/lib/database/schema";
import { ensureRoundVideoVotesTable } from "./ensure-round-video-votes";
import { getVideoById } from "./video-repository";

type Db = Awaited<ReturnType<typeof getDBFromContext>>;

export async function videoAllowsVotes(corpus: Db, videoId: string): Promise<boolean> {
  try {
    const [row] = await corpus
      .select({
        title: videos.title,
        style: videos.style,
        category: videos.category,
        demoStyle: videos.demoStyle,
      })
      .from(videos)
      .where(eq(videos.videoId, videoId))
      .limit(1);
    if (row) return canVoteOnVideo(row);
  } catch {
    // Unseeded local D1 may be missing the videos table; the watch page
    // still loads from the JSON fallback, so eligibility follows that.
  }

  // Unseeded local D1 still serves the watch page from the JSON fallback, so
  // eligibility has to follow that same library.
  const tuple = await getVideoById(videoId);
  if (!tuple) return false;
  return canVoteOnVideo({
    title: typeof tuple[1] === "string" ? tuple[1] : "",
    style: typeof tuple[6] === "number" ? tuple[6] : null,
    category: typeof tuple[6] === "string" ? tuple[6] : null,
    demoStyle: typeof tuple[21] === "number" ? tuple[21] : null,
  });
}

export async function getRoundVideoVotes(
  db: Db,
  videoId: string,
  userId: string | null,
): Promise<RoundVideoVoteState> {
  await ensureRoundVideoVotesTable(db);
  const counts = await db
    .select({
      side: roundVideoVotes.side,
      n: sql<number>`count(*)`.mapWith(Number),
    })
    .from(roundVideoVotes)
    .where(eq(roundVideoVotes.videoId, videoId))
    .groupBy(roundVideoVotes.side);

  let aff = 0;
  let neg = 0;
  for (const row of counts) {
    if (row.side === "aff") aff = row.n;
    if (row.side === "neg") neg = row.n;
  }

  let myVote: OwnRoundVote | null = null;
  if (userId) {
    const [mine] = await db
      .select({ side: roundVideoVotes.side, reason: roundVideoVotes.reason })
      .from(roundVideoVotes)
      .where(and(eq(roundVideoVotes.videoId, videoId), eq(roundVideoVotes.userId, userId)))
      .limit(1);
    if (mine && (mine.side === "aff" || mine.side === "neg")) {
      myVote = { side: mine.side, reason: mine.reason };
    }
  }

  return { aff, neg, signedIn: userId !== null, myVote };
}

export async function castRoundVideoVote(
  db: Db,
  input: { videoId: string; userId: string; side: RoundVoteSide; reason: string },
): Promise<RoundVideoVoteState> {
  await ensureRoundVideoVotesTable(db);
  const now = new Date();
  try {
    await db
      .insert(roundVideoVotes)
      .values({
        videoId: input.videoId,
        userId: input.userId,
        side: input.side,
        reason: input.reason,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [roundVideoVotes.videoId, roundVideoVotes.userId],
        set: { side: input.side, reason: input.reason, updatedAt: now },
      });
  } catch {
    // Drizzle puts bound values in the thrown query error; the reason must
    // not reach the Worker log.
    throw new Error("Could not save the vote.");
  }
  return getRoundVideoVotes(db, input.videoId, input.userId);
}
