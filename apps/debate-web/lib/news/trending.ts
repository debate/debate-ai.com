/**
 * @fileoverview Serves the research-agent homepage trending-news widget from
 * this app (`GET /api/news/trending`), so Debate AI does not 404 on the path
 * research-agent-ui defaults to.
 *
 * The browser never sees The News API key: `handleTrendingNewsRequest` from
 * `trending-news-api/server` runs here. When no `THE_NEWS_API_KEY` is set and
 * the request did not pick Hacker News (`source=hckr` / `source=hckrnews`), the
 * route rewrites to `source=hckrnews` so the widget still shows headlines
 * without a paid news key.
 */

import { handleTrendingNewsRequest } from "trending-news-api/server"
import { getEnv } from "@/lib/env"
import {
  DEFAULT_NEWS_WIDGET_SETTINGS,
  type NewsWidgetSettings,
} from "./trending-settings"

const HCKR_SOURCES = new Set(["hckr", "hckrnews"])

/** The News API token from the Worker binding or local `.env`. */
export function getNewsApiKey(): string | undefined {
  return getEnv("THE_NEWS_API_KEY") || undefined
}

/**
 * When the site has no News API key and the caller asked for Wikipedia
 * trending (the widget default), serve Hacker News instead so `/doc` is not a
 * blank error card.
 */
export function resolveTrendingRequest(request: Request, apiKey: string | undefined): Request {
  const url = new URL(request.url)
  const source = url.searchParams.get("source")
  if (apiKey || (source && HCKR_SOURCES.has(source))) return request
  url.searchParams.set("source", "hckrnews")
  if (!url.searchParams.has("limit")) {
    url.searchParams.set("limit", String(DEFAULT_NEWS_WIDGET_SETTINGS.maxTopics))
  }
  return new Request(url.toString(), { headers: request.headers })
}

/**
 * Answers a trending-news request for the research-agent homepage widget.
 *
 * @param request - Incoming `GET /api/news/trending` request.
 * @param settings - Site widget settings; when disabled, returns an empty list.
 */
export async function serveTrendingNews(
  request: Request,
  settings: NewsWidgetSettings = DEFAULT_NEWS_WIDGET_SETTINGS,
): Promise<Response> {
  if (!settings.enabled) {
    return Response.json(
      { source: "disabled", date: "", topics: [] },
      {
        headers: {
          "Cache-Control": "public, max-age=60",
          "X-Trending-News-Cache": "OFF",
        },
      },
    )
  }

  const apiKey = getNewsApiKey()
  const upstream = resolveTrendingRequest(request, apiKey)
  const response = await handleTrendingNewsRequest(upstream, { apiKey })

  // Rebuild so we control Cache-Control rather than passing the package's
  // worker-oriented headers straight through.
  const body = await response.text()
  return new Response(body, {
    status: response.status,
    headers: {
      "content-type": "application/json",
      "Cache-Control": response.status === 200 ? "public, max-age=600" : "no-store",
      "X-Trending-News-Cache": "BYPASS",
    },
  })
}
