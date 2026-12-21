import { NextResponse, type NextRequest } from "next/server";
import { getCorpusDBFromContext } from "@/lib/database/context";
import { loadVideoBracket } from "@/lib/videos/load-video-bracket";

/**
 * The tournament bracket for one round video.
 *
 * Query: `id` — the YouTube video id. Uses the saved bracket match when the
 * admin fill has stored one, otherwise matches the tournament live. Public:
 * it only reads published tournament results, never captions or recordings.
 */
export async function GET(request: NextRequest) {
  const id = (new URL(request.url).searchParams.get("id") ?? "").trim().slice(0, 64);
  if (!id) return NextResponse.json({ error: "Missing video id" }, { status: 400 });
  try {
    const db = await getCorpusDBFromContext();
    const body = await loadVideoBracket(db, id);
    return NextResponse.json(body, {
      headers: { "Cache-Control": "public, max-age=60, s-maxage=600" },
    });
  } catch (error) {
    console.error("Failed to load tournament bracket", error);
    return NextResponse.json({ error: "Failed to load tournament bracket" }, { status: 500 });
  }
}
