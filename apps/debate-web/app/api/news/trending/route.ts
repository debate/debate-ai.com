/**
 * @fileoverview Trending news for the research-agent homepage widget:
 * `GET /api/news/trending`. Keeps any News API key server-side and falls back
 * to Hacker News when no key is configured.
 */

import { serveTrendingNews } from "@/lib/news/trending"

export async function GET(request: Request) {
  return serveTrendingNews(request)
}
