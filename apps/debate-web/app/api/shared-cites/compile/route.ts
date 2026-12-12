/**
 * @fileoverview Compiles Shared Cites card Markdown for the fumadocs MDX
 * viewer (`@fumadocs/mdx-remote`, Markdown format — untrusted card text).
 *
 * @module app/api/shared-cites/compile/route
 */
import { NextResponse } from "next/server"
import {
  compileSharedCiteMarkdown,
  SHARED_CITE_MARKDOWN_MAX_CHARS,
} from "@debate-ai/help-docs/lib/shared-cites/compile"
import { withRouteErrors } from "@/lib/api/route-errors"

type CompileBody = {
  markdown?: unknown
}

/**
 * POST `{ markdown }` → `{ compiled }` JavaScript string for
 * `executeMdxSync` on the client.
 */
export const POST = withRouteErrors("POST /api/shared-cites/compile", async (request: Request) => {
  let body: CompileBody
  try {
    body = (await request.json()) as CompileBody
  } catch {
    return NextResponse.json({ error: "Expected JSON body" }, { status: 400 })
  }

  if (typeof body.markdown !== "string") {
    return NextResponse.json({ error: "markdown must be a string" }, { status: 400 })
  }
  if (body.markdown.length > SHARED_CITE_MARKDOWN_MAX_CHARS) {
    return NextResponse.json(
      { error: `markdown exceeds ${SHARED_CITE_MARKDOWN_MAX_CHARS} characters` },
      { status: 413 },
    )
  }

  const { compiled } = await compileSharedCiteMarkdown(body.markdown)
  return NextResponse.json(
    { compiled },
    { headers: { "Cache-Control": "private, max-age=60" } },
  )
})
