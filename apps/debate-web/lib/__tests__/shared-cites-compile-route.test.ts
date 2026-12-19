/**
 * @fileoverview POST /api/shared-cites/compile returns fumadocs compiled JS.
 */
import { beforeEach, describe, expect, it, vi } from "vite-plus/test"

vi.mock("@debate-ai/help-docs/lib/shared-cites/compile", () => ({
  SHARED_CITE_MARKDOWN_MAX_CHARS: 1000,
  compileSharedCiteMarkdown: vi.fn(async (markdown: string) => ({
    compiled: `compiled:${markdown.slice(0, 20)}`,
  })),
}))

describe("POST /api/shared-cites/compile", () => {
  beforeEach(() => {
    vi.resetModules()
  })

  it("compiles a markdown body", async () => {
    const { POST } = await import("../../app/api/shared-cites/compile/route")
    const res = await POST(
      new Request("http://localhost/api/shared-cites/compile", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ markdown: "==hi==" }),
      }),
    )
    expect(res.status).toBe(200)
    const json = (await res.json()) as { compiled: string }
    expect(json.compiled).toContain("compiled:==hi==")
  })

  it("rejects a missing markdown field", async () => {
    const { POST } = await import("../../app/api/shared-cites/compile/route")
    const res = await POST(
      new Request("http://localhost/api/shared-cites/compile", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      }),
    )
    expect(res.status).toBe(400)
  })
})
