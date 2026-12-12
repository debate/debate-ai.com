import { NextResponse, type NextRequest } from "next/server";
import {
  RELATED_VIDEO_PAGE_SIZE,
  isRelatedVideoCategoryKey,
} from "@debate-ai/videos/src/data/related-videos";
import {
  getRelatedVideosPage,
  getVideoById,
} from "@/lib/videos/video-repository";

/**
 * Paginated related videos for a watch page.
 *
 * The first page still arrives with the watch page HTML so the list paints
 * without a second round trip; later pages (and category filters) come from
 * here as the reader scrolls or picks a label above the list. Relatedness is
 * the same ordered passes as {@link getRelatedVideosPage}: same tournament,
 * same format or lecture category, then the rest of the library by recency.
 *
 * Query parameters:
 * - `videoId` — YouTube id of the video being watched (required)
 * - `limit` / `offset` — page size (capped) and how many related videos to skip
 * - `category` — `tournament`, `format`, or `more` to restrict to one pass
 */
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const videoId = (searchParams.get("videoId") ?? "").trim();
  if (!videoId) {
    return NextResponse.json({ error: "videoId is required" }, { status: 400 });
  }

  const limitParam = Number.parseInt(searchParams.get("limit") ?? "", 10);
  const offsetParam = Number.parseInt(searchParams.get("offset") ?? "", 10);
  const categoryParam = searchParams.get("category");
  if (categoryParam && !isRelatedVideoCategoryKey(categoryParam)) {
    return NextResponse.json({ error: "Unknown related category" }, { status: 400 });
  }

  try {
    const video = await getVideoById(videoId);
    if (!video) {
      return NextResponse.json({ error: "Video not found" }, { status: 404 });
    }

    const page = await getRelatedVideosPage(video, {
      limit: Number.isFinite(limitParam) ? limitParam : RELATED_VIDEO_PAGE_SIZE,
      offset: Number.isFinite(offsetParam) ? offsetParam : 0,
      category: categoryParam && isRelatedVideoCategoryKey(categoryParam) ? categoryParam : null,
    });
    return NextResponse.json(page);
  } catch (error) {
    console.error("Failed to load related videos", error);
    return NextResponse.json({ error: "Failed to load related videos" }, { status: 500 });
  }
}
