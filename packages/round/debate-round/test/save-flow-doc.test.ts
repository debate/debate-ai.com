/**
 * @fileoverview `round/save-flow-doc.ts`: the `POST /api/doc/documents`
 * request behind **Open flow as doc** — body shape, the editor link, and a
 * readable error for a signed-out 401, a server error, a non-JSON reply, a
 * missing id and a network failure.
 */

import { describe, expect, it, vi } from "vite-plus/test"
import { DEFAULT_DOCS_URL, reasonDocHref, saveFlowAsDoc } from "../src/round/save-flow-doc"

const reply = (status: number, body: unknown) =>
  vi.fn(async () =>
    new Response(typeof body === "string" ? body : JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    }),
  ) as unknown as typeof fetch

const doc = { title: "1AC flow", html: "<p>x</p>" }

describe("saveFlowAsDoc", () => {
  it("posts the doc as HTML that must land in an account, and returns the editor link", async () => {
    const fetchImpl = reply(200, { id: 42 })
    await expect(saveFlowAsDoc(doc, { fetchImpl })).resolves.toEqual({ id: 42, href: "/reason-editor?doc=42" })
    const [url, init] = (fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls[0]
    expect(url).toBe(DEFAULT_DOCS_URL)
    expect(init.method).toBe("POST")
    expect(init.credentials).toBe("include")
    expect(JSON.parse(init.body)).toEqual({ title: "1AC flow", content: "<p>x</p>", format: "html", requireAccount: true })
  })

  it("uses a custom docs URL", async () => {
    const fetchImpl = reply(200, { id: 1 })
    await saveFlowAsDoc(doc, { fetchImpl, docsUrl: "/x/docs" })
    expect((fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls[0][0]).toBe("/x/docs")
  })

  it("asks the user to sign in on a 401", async () => {
    await expect(saveFlowAsDoc(doc, { fetchImpl: reply(401, { error: "nope" }) })).rejects.toThrow(
      "Sign in to save this flow to your files.",
    )
  })

  it("passes the server's error through, or just the failure on a non-JSON body", async () => {
    await expect(saveFlowAsDoc(doc, { fetchImpl: reply(400, { error: "Bad title" }) })).rejects.toThrow(
      "Couldn't save this flow to your files: Bad title",
    )
    await expect(saveFlowAsDoc(doc, { fetchImpl: reply(500, "<html>oops") })).rejects.toThrow(
      /^Couldn't save this flow to your files$/,
    )
  })

  it.each([[{}], [{ id: "7" }], [{ id: 0 }], [{ id: 1.5 }]])("rejects a reply without a usable id: %j", async (body) => {
    await expect(saveFlowAsDoc(doc, { fetchImpl: reply(200, body) })).rejects.toThrow(/didn't return the new file/)
  })

  it("explains a network failure", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError("Failed to fetch")
    }) as unknown as typeof fetch
    await expect(saveFlowAsDoc(doc, { fetchImpl })).rejects.toThrow(/check your connection/)
  })
})

describe("reasonDocHref", () => {
  it("links to the REASON editor by row id", () => {
    expect(reasonDocHref(5)).toBe("/reason-editor?doc=5")
  })
})
