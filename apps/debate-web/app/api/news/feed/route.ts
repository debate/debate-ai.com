/**
 * @fileoverview Public Newsfeed: latest caselist files and full Aff/Neg debates
 * from the last three months, grouped by format.
 */

import { NextResponse } from "next/server"
import { getDBFromContext } from "@/lib/database/context"
import { buildNewsfeed } from "@/lib/news/newsfeed"

export async function GET() {
  try {
    const db = await getDBFromContext()
    const feed = await buildNewsfeed(db)
    return NextResponse.json(feed)
  } catch (error) {
    console.error("[news/feed]", error)
    return NextResponse.json({ error: "Failed to load newsfeed" }, { status: 500 })
  }
}
