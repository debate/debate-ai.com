/**
 * @fileoverview Public settings for the research-agent homepage news widget:
 * `GET /api/news/settings`. No secrets — only display defaults the widget
 * reads before fetching headlines.
 */

import { NextResponse } from "next/server"
import { newsWidgetSettingsPayload } from "@/lib/news/trending-settings"

export async function GET() {
  return NextResponse.json(newsWidgetSettingsPayload(), {
    headers: {
      // Short: flipping the widget off (when admin lands) should take effect soon.
      "Cache-Control": "public, max-age=60",
    },
  })
}
