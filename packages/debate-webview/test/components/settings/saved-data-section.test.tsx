/** @vitest-environment jsdom */
/**
 * @fileoverview Settings → "Saved to your account": counts for a signed-in
 * user, a sign-in hint (and no request) when signed out, and a load failure.
 */
import { act } from "react"
import { createRoot } from "react-dom/client"
import { afterEach, describe, expect, it, vi } from "vitest"

let user: { id: string } | null = { id: "u1" }
vi.doMock("../../../src/lib/hooks/useSession", () => ({
  useSession: () => ({ user, isLoading: false }),
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

afterEach(() => {
  document.body.innerHTML = ""
  user = { id: "u1" }
  vi.unstubAllGlobals()
})

async function mount(manage: string | null = null) {
  const { SavedDataSection } = await import("../../../src/components/settings/sections/SavedDataSection")
  const host = document.createElement("div")
  document.body.appendChild(host)
  const root = createRoot(host)
  await act(async () => root.render(<SavedDataSection manage={manage} />))
  return host
}

describe("SavedDataSection", () => {
  it("lists the per-kind counts for a signed-in user", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ total: 3, items: [{ key: "docs", label: "Documents", count: 2 }, { key: "flows", label: "Flows", count: 1 }] }),
    })
    vi.stubGlobal("fetch", fetchMock)
    const host = await mount()
    expect(fetchMock).toHaveBeenCalledWith("/api/settings/saved-data")
    expect(host.textContent).toContain("Documents")
    expect(host.textContent).toContain("2")
    expect(host.textContent).toContain("Flows")
  })

  it("shows Recent work from its own route once something is saved", async () => {
    const fetchMock = vi.fn(async (url: string) => ({
      ok: true,
      json: async () =>
        url === "/api/settings/saved-data/recent"
          ? { items: [{ kind: "docs", id: 7, title: "Neg blocks", updatedAt: new Date().toISOString(), href: "/reason-editor?doc=7" }] }
          : { total: 1, items: [{ key: "docs", label: "Documents", count: 1 }] },
    }))
    vi.stubGlobal("fetch", fetchMock)
    const host = await mount()
    expect(fetchMock).toHaveBeenCalledWith("/api/settings/saved-data/recent")
    expect(host.querySelector('ul[aria-label="Recent work"] a[href="/reason-editor?doc=7"]')?.textContent).toBe("Neg blocks")
  })

  it("links to the bulk export only when something is saved", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ total: 1, items: [{ key: "docs", label: "Documents", count: 1 }] }) }))
    expect((await mount()).querySelector('a[href="/api/settings/saved-data?export=all"]')).not.toBeNull()
    document.body.innerHTML = ""
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ total: 0, items: [{ key: "docs", label: "Documents", count: 0 }] }) }))
    expect((await mount()).querySelector('a[href*="export=all"]')).toBeNull()
  })

  it("links to Export settings whenever signed in, even with nothing else saved", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ total: 0, items: [{ key: "docs", label: "Documents", count: 0 }] }) }))
    const link = (await mount()).querySelector<HTMLAnchorElement>('a[href="/api/settings/saved-data?export=settings"]')
    expect(link?.textContent).toBe("Export settings")
    expect(link?.hasAttribute("download")).toBe(true)
    document.body.innerHTML = ""
    user = null
    vi.stubGlobal("fetch", vi.fn())
    expect((await mount()).querySelector('a[href*="export=settings"]')).toBeNull()
  })

  it("lists synced tool collections under a Tool data heading when present", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          total: 2,
          items: [{ key: "docs", label: "Documents", count: 0 }],
          tools: [{ collection: "flowKeymap", label: "Flow Editor Shortcuts", count: 2 }],
        }),
      }),
    )
    const host = await mount()
    expect(host.textContent).toContain("Tool data")
    expect(host.textContent).toContain("Flow Editor Shortcuts")
  })

  it("gives each tool row an Export link that downloads just that tool's data", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          total: 3,
          items: [{ key: "docs", label: "Documents", count: 0 }],
          tools: [
            { collection: "flowKeymap", label: "Flow Editor Shortcuts", count: 2 },
            { collection: "pinnedDebates", label: "Pinned Debates", count: 1 },
          ],
        }),
      }),
    )
    const host = await mount()
    const exports = [...host.querySelectorAll('dd a[href*="export=tool"]')]
    expect(exports.map((a) => [a.getAttribute("href"), a.getAttribute("aria-label"), a.hasAttribute("download")])).toEqual([
      ["/api/settings/saved-data?export=tool&collection=flowKeymap", "Export Flow Editor Shortcuts as JSON", true],
      ["/api/settings/saved-data?export=tool&collection=pinnedDebates", "Export Pinned Debates as JSON", true],
    ])
  })

  it("omits the Tool data heading when there are no tool records", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, json: async () => ({ total: 0, items: [], tools: [] }) }),
    )
    const host = await mount()
    expect(host.textContent).not.toContain("Tool data")
  })

  it("lists tools' own SQL tables under More saved work, each linked to its page", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          total: 3,
          items: [{ key: "docs", label: "Documents", count: 0 }],
          sqlTools: [
            { key: "roundPairings", label: "Briefings", count: 2, href: "/research?section=briefings" },
            { key: "quickCards", label: "Quick cards", count: 1, href: "/reason-editor" },
          ],
        }),
      }),
    )
    const host = await mount()
    const list = host.querySelector('dl[aria-label="More saved work"]')
    expect(list).not.toBeNull()
    const rows = [...list!.querySelectorAll(":scope > div")].map((row) => [
      row.querySelector("dt a")?.getAttribute("href"),
      row.querySelector("dt")?.textContent,
      row.querySelector("dd span")?.textContent,
    ])
    expect(rows).toEqual([
      ["/research?section=briefings", "Briefings", "2"],
      ["/reason-editor", "Quick cards", "1"],
    ])
    // Each row has a Manage toggle, and nothing else that acts on the rows.
    expect([...list!.querySelectorAll("button")].map((btn) => btn.textContent)).toEqual(["Manage", "Manage"])
  })

  it("gives each More saved work row an Export link for that table only", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          total: 3,
          items: [{ key: "docs", label: "Documents", count: 0 }],
          sqlTools: [
            { key: "roundPairings", label: "Briefings", count: 2, href: "/research?section=briefings" },
            { key: "learnDecks", label: "Flashcard decks", count: 1, href: "/reason-editor", restorable: true },
          ],
        }),
      }),
    )
    const host = await mount()
    const links = [...host.querySelectorAll('dl[aria-label="More saved work"] dd a')]
    expect(links.map((a) => [a.textContent, a.getAttribute("href"), a.getAttribute("aria-label"), a.hasAttribute("download")])).toEqual([
      ["Export", "/api/settings/saved-data?export=sql&key=roundPairings", "Export Briefings as JSON", true],
      ["Export", "/api/settings/saved-data?export=sql&key=learnDecks", "Export Flashcard decks as JSON", true],
    ])
    expect(links[0].getAttribute("title")).toContain("doesn't read these back yet")
    // A table Restore writes back says so instead.
    expect(links[1].getAttribute("title")).toBe("Download your flashcard decks as JSON; Restore from export… reads it back")
  })

  it("omits More saved work when the server sends none or predates it", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ total: 1, items: [{ key: "docs", label: "Documents", count: 1 }], sqlTools: [] }) }))
    expect((await mount()).textContent).not.toContain("More saved work")
    document.body.innerHTML = ""
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ total: 1, items: [{ key: "docs", label: "Documents", count: 1 }] }) }))
    expect((await mount()).textContent).not.toContain("More saved work")
  })

  it("links each kind and tool collection to its tool, and leaves rows without an href as plain text", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          total: 4,
          items: [
            { key: "wordCountRounds", label: "Word-count rounds", count: 1, href: "/word-count" },
            { key: "drills", label: "Drill sets", count: 1 },
          ],
          tools: [
            { collection: "flowKeymap", label: "Flow Editor Shortcuts", count: 1, href: "/debate" },
            { collection: "vulnerabilityReports", label: "Vulnerability Reports", count: 1, href: null },
          ],
        }),
      }),
    )
    const host = await mount()
    const links = [...host.querySelectorAll("dt a")].map((a) => [a.textContent, a.getAttribute("href")])
    expect(links).toEqual([
      ["Word-count rounds", "/word-count"],
      ["Flow Editor Shortcuts", "/debate"],
    ])
    const plain = [...host.querySelectorAll("dt")].filter((dt) => !dt.querySelector("a")).map((dt) => dt.textContent)
    expect(plain).toEqual(["Drill sets", "Vulnerability Reports"])
  })

  it("shows a sign-in hint without calling the API when signed out", async () => {
    user = null
    const fetchMock = vi.fn()
    vi.stubGlobal("fetch", fetchMock)
    const host = await mount()
    expect(fetchMock).not.toHaveBeenCalled()
    expect(host.textContent).toContain("Sign in")
  })

  it("shows an error message when the request fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 500 }))
    const host = await mount()
    expect(host.textContent).toContain("Couldn't load your saved data")
  })
})

describe("SavedDataSection manage", () => {
  it("lists a kind's items and deletes one after confirmation", async () => {
    const fetchMock = vi.fn(async (url: string, init?: { method?: string }) => {
      if (init?.method === "DELETE") return { ok: true, json: async () => ({ ok: true }) }
      if (url === "/api/settings/saved-data/flows") {
        return { ok: true, json: async () => ({ items: [{ id: 7, title: "NC case", updatedAt: "2024-01-01T00:00:00.000Z", href: null }] }) }
      }
      return { ok: true, json: async () => ({ total: 1, items: [{ key: "flows", label: "Flows", count: 1 }] }) }
    })
    vi.stubGlobal("fetch", fetchMock)
    vi.stubGlobal("confirm", () => true)
    const host = await mount()
    const manage = [...host.querySelectorAll("button")].find((b) => b.textContent === "Manage")!
    await act(async () => manage.click())
    expect(host.textContent).toContain("NC case")
    const exportLink = [...host.querySelectorAll("a")].find((a) => a.textContent === "Export")!
    expect(exportLink.getAttribute("href")).toBe("/api/settings/saved-data/flows?id=7")
    expect(exportLink.hasAttribute("download")).toBe(true)
    const del = [...host.querySelectorAll("button")].find((b) => b.textContent === "Delete")!
    await act(async () => del.click())
    expect(fetchMock).toHaveBeenCalledWith("/api/settings/saved-data/flows?id=7", { method: "DELETE" })
    expect(host.textContent).not.toContain("NC case")
  })

  it("lists drill sets with open and export links but no Delete when the server marks them read-only", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url === "/api/settings/saved-data/drills") {
        return {
          ok: true,
          json: async () => ({
            items: [{ id: 4, title: "Round 12 · 3 drills", updatedAt: "2024-01-01T00:00:00.000Z", href: "/practice/drills" }],
            hasMore: false,
            deletable: false,
          }),
        }
      }
      return { ok: true, json: async () => ({ total: 1, items: [{ key: "drills", label: "Drill sets", count: 1 }] }) }
    })
    vi.stubGlobal("fetch", fetchMock)
    const host = await mount()
    await act(async () => [...host.querySelectorAll("button")].find((b) => b.textContent === "Manage")!.click())
    expect(fetchMock).toHaveBeenCalledWith("/api/settings/saved-data/drills")
    const open = [...host.querySelectorAll("a")].find((a) => a.textContent === "Round 12 · 3 drills")!
    expect(open.getAttribute("href")).toBe("/practice/drills")
    const exportLink = [...host.querySelectorAll("a")].find((a) => a.textContent === "Export")!
    expect(exportLink.getAttribute("href")).toBe("/api/settings/saved-data/drills?id=4")
    expect([...host.querySelectorAll("button")].some((b) => b.textContent === "Delete")).toBe(false)
    expect(host.textContent).toContain("use Clear on the Drill Sets page")
  })

  it("lists word-count rounds read-only, pointing to Clear on the Word Count page", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url === "/api/settings/saved-data/wordCountRounds") {
        return {
          ok: true,
          json: async () => ({
            items: [{ id: 9, title: "Word-count round · 2 speeches", updatedAt: "2024-01-01T00:00:00.000Z", href: "/word-count" }],
            hasMore: false,
            deletable: false,
          }),
        }
      }
      return { ok: true, json: async () => ({ total: 1, items: [{ key: "wordCountRounds", label: "Word-count rounds", count: 1, href: "/word-count" }] }) }
    })
    vi.stubGlobal("fetch", fetchMock)
    const host = await mount()
    await act(async () => [...host.querySelectorAll("button")].find((b) => b.textContent === "Manage")!.click())
    expect(fetchMock).toHaveBeenCalledWith("/api/settings/saved-data/wordCountRounds")
    const open = [...host.querySelectorAll("a")].find((a) => a.textContent === "Word-count round · 2 speeches")!
    expect(open.getAttribute("href")).toBe("/word-count")
    const exportLink = [...host.querySelectorAll("a")].find((a) => a.textContent === "Export")!
    expect(exportLink.getAttribute("href")).toBe("/api/settings/saved-data/wordCountRounds?id=9")
    expect([...host.querySelectorAll("button")].some((b) => b.textContent === "Delete")).toBe(false)
    expect(host.textContent).toContain("use Clear on the Word Count page")
  })

  it.each([
    ["judgeDecisions", "Judge decisions", "/practice/judge-decision", "Aff wins · Tabula Rasa", "use Clear on the AI Judge Decision page"],
    ["speeches", "Sent speeches", "/speech-documents", "Tariffs raise prices.", "use the trash button or Clear history on the Speech Documents page"],
  ])("lists %s read-only with open and export links, pointing to where they are removed", async (kind, label, href, title, hint) => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url === `/api/settings/saved-data/${kind}`) {
        return { ok: true, json: async () => ({ items: [{ id: 3, title, updatedAt: "2024-01-01T00:00:00.000Z", href }], hasMore: false, deletable: false }) }
      }
      return { ok: true, json: async () => ({ total: 1, items: [{ key: kind, label, count: 1, href }] }) }
    })
    vi.stubGlobal("fetch", fetchMock)
    const host = await mount()
    await act(async () => [...host.querySelectorAll("button")].find((b) => b.textContent === "Manage")!.click())
    expect(fetchMock).toHaveBeenCalledWith(`/api/settings/saved-data/${kind}`)
    expect([...host.querySelectorAll("a")].find((a) => a.textContent === title)!.getAttribute("href")).toBe(href)
    expect([...host.querySelectorAll("a")].find((a) => a.textContent === "Export")!.getAttribute("href")).toBe(`/api/settings/saved-data/${kind}?id=3`)
    expect([...host.querySelectorAll("button")].some((b) => b.textContent === "Delete")).toBe(false)
    expect(host.textContent).toContain(hint)
  })

  it("lists online debates by their text ids, read-only, pointing to the challenges board", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url === "/api/settings/saved-data/onlineDebates") {
        return {
          ok: true,
          json: async () => ({
            items: [{ id: "c-1a2b", title: "Public Forum: Resolved: tariffs · Neg · Won", updatedAt: "2026-12-01T00:00:00.000Z", href: "/practice/debates?section=challenges" }],
            hasMore: false,
            deletable: false,
          }),
        }
      }
      return { ok: true, json: async () => ({ total: 1, items: [{ key: "onlineDebates", label: "Online debates", count: 1, href: "/practice/debates?section=challenges" }] }) }
    })
    vi.stubGlobal("fetch", fetchMock)
    const host = await mount()
    await act(async () => [...host.querySelectorAll("button")].find((b) => b.textContent === "Manage")!.click())
    expect(fetchMock).toHaveBeenCalledWith("/api/settings/saved-data/onlineDebates")
    expect([...host.querySelectorAll("a")].find((a) => a.textContent === "Public Forum: Resolved: tariffs · Neg · Won")!.getAttribute("href")).toBe("/practice/debates?section=challenges")
    expect([...host.querySelectorAll("a")].find((a) => a.textContent === "Export")!.getAttribute("href")).toBe("/api/settings/saved-data/onlineDebates?id=c-1a2b")
    expect([...host.querySelectorAll("button")].some((b) => b.textContent === "Delete" || b.textContent === "Rename")).toBe(false)
    expect(host.textContent).toContain("Cancel, decline or concede one on the challenges board")
  })

  it("keeps Delete for servers that predate the deletable flag", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        url === "/api/settings/saved-data/docs"
          ? { ok: true, json: async () => ({ items: [{ id: 1, title: "Aff", updatedAt: "2024-01-01T00:00:00.000Z", href: null }] }) }
          : { ok: true, json: async () => ({ total: 1, items: [{ key: "docs", label: "Documents", count: 1 }] }) },
      ),
    )
    const host = await mount()
    await act(async () => [...host.querySelectorAll("button")].find((b) => b.textContent === "Manage")!.click())
    expect([...host.querySelectorAll("button")].some((b) => b.textContent === "Delete")).toBe(true)
  })

  it("loads further pages of a kind with a Load more button", async () => {
    const item = (id: number) => ({ id, title: `Flow ${id}`, updatedAt: "2024-01-01T00:00:00.000Z", href: null })
    const fetchMock = vi.fn(async (url: string) => {
      if (url === "/api/settings/saved-data/flows") return { ok: true, json: async () => ({ items: [item(2), item(1)], hasMore: true }) }
      if (url === "/api/settings/saved-data/flows?offset=2") return { ok: true, json: async () => ({ items: [item(1), item(0)], hasMore: false }) }
      return { ok: true, json: async () => ({ total: 3, items: [{ key: "flows", label: "Flows", count: 3 }] }) }
    })
    vi.stubGlobal("fetch", fetchMock)
    const host = await mount()
    await act(async () => [...host.querySelectorAll("button")].find((b) => b.textContent === "Manage")!.click())
    const more = [...host.querySelectorAll("button")].find((b) => b.textContent === "Load more")!
    await act(async () => more.click())
    expect(fetchMock).toHaveBeenCalledWith("/api/settings/saved-data/flows?offset=2")
    expect(host.querySelectorAll("ul[aria-label] li")).toHaveLength(3)
    expect([...host.querySelectorAll("button")].some((b) => b.textContent === "Load more")).toBe(false)
  })
  it("searches a kind by title on the server and keeps the query when loading more", async () => {
    const item = (id: number, title: string) => ({ id, title, updatedAt: "2024-01-01T00:00:00.000Z", href: null })
    const fetchMock = vi.fn(async (url: string) => {
      if (url === "/api/settings/saved-data/docs") return { ok: true, json: async () => ({ items: [item(1, "Aff case"), item(2, "Neg blocks")], hasMore: false }) }
      if (url === "/api/settings/saved-data/docs?q=neg+50%25") return { ok: true, json: async () => ({ items: [item(2, "Neg 50% blocks")], hasMore: true }) }
      if (url === "/api/settings/saved-data/docs?offset=1&q=neg+50%25") return { ok: true, json: async () => ({ items: [item(3, "Neg 50% file")], hasMore: false }) }
      if (url === "/api/settings/saved-data/docs?q=zzz") return { ok: true, json: async () => ({ items: [], hasMore: false }) }
      return { ok: true, json: async () => ({ total: 2, items: [{ key: "docs", label: "Documents", count: 2 }] }) }
    })
    vi.stubGlobal("fetch", fetchMock)
    const host = await mount()
    await act(async () => [...host.querySelectorAll("button")].find((b) => b.textContent === "Manage")!.click())
    const input = host.querySelector<HTMLInputElement>('input[type="search"]')!
    expect(input.getAttribute("aria-label")).toBe("Search saved documents by title")
    const type = async (value: string) => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!
      await act(async () => {
        setter.call(input, value)
        input.dispatchEvent(new Event("input", { bubbles: true }))
      })
    }
    const submit = async () => act(async () => host.querySelector<HTMLFormElement>('form[role="search"]')!.requestSubmit())

    await type("  neg 50%  ")
    await submit()
    expect(fetchMock).toHaveBeenCalledWith("/api/settings/saved-data/docs?q=neg+50%25")
    expect(host.textContent).toContain("Neg 50% blocks")
    expect(host.textContent).not.toContain("Aff case")

    await act(async () => [...host.querySelectorAll("button")].find((b) => b.textContent === "Load more")!.click())
    expect(fetchMock).toHaveBeenCalledWith("/api/settings/saved-data/docs?offset=1&q=neg+50%25")
    expect(host.querySelectorAll("ul[aria-label] li")).toHaveLength(2)

    await type("zzz")
    await submit()
    expect(host.textContent).toContain('No saved documents match "zzz".')

    // Clearing the box lists everything again without pressing Search.
    await type("")
    expect(host.textContent).toContain("Aff case")
    expect(host.textContent).not.toContain("No saved documents match")
  })
})


describe("SavedDataSection More saved work manage", () => {
  const summary = {
    total: 2,
    items: [{ key: "docs", label: "Documents", count: 0 }],
    sqlTools: [{ key: "learnDecks", label: "Flashcard decks", count: 2, href: "/reason-editor" }],
  }

  it("lists a table's rows read-only from the More saved work route, with open and per-row export links", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url === "/api/settings/saved-data/more/learnDecks") {
        return {
          ok: true,
          json: async () => ({ items: [{ id: 5, title: "Econ terms", updatedAt: "2024-01-01T00:00:00.000Z", href: "/reason-editor" }], hasMore: false, deletable: false }),
        }
      }
      return { ok: true, json: async () => summary }
    })
    vi.stubGlobal("fetch", fetchMock)
    const host = await mount()
    const manage = [...host.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === "Manage saved flashcard decks")!
    expect(manage.getAttribute("aria-expanded")).toBe("false")
    await act(async () => manage.click())
    expect(fetchMock).toHaveBeenCalledWith("/api/settings/saved-data/more/learnDecks")
    expect(manage.textContent).toBe("Hide")
    expect([...host.querySelectorAll("a")].find((a) => a.textContent === "Econ terms")!.getAttribute("href")).toBe("/reason-editor")
    const exportLink = host.querySelector('a[aria-label="Export Econ terms as JSON"]')!
    expect(exportLink.getAttribute("href")).toBe("/api/settings/saved-data/more/learnDecks?id=5")
    expect(exportLink.hasAttribute("download")).toBe(true)
    expect([...host.querySelectorAll("button")].some((b) => b.textContent === "Delete")).toBe(false)
    expect(host.textContent).toContain("To remove flashcard decks, open them in their tool")
    await act(async () => manage.click())
    expect(host.textContent).not.toContain("Econ terms")
  })

  it("searches the table's rows on the server", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.startsWith("/api/settings/saved-data/more/learnDecks")) return { ok: true, json: async () => ({ items: [], hasMore: false, deletable: false }) }
      return { ok: true, json: async () => summary }
    })
    vi.stubGlobal("fetch", fetchMock)
    const host = await mount()
    await act(async () => [...host.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === "Manage saved flashcard decks")!.click())
    const input = host.querySelector<HTMLInputElement>('input[aria-label="Search saved flashcard decks by title"]')!
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!
      setter.call(input, "econ")
      input.dispatchEvent(new Event("input", { bubbles: true }))
    })
    await act(async () => input.form!.requestSubmit())
    expect(fetchMock).toHaveBeenCalledWith("/api/settings/saved-data/more/learnDecks?q=econ")
    expect(host.textContent).toContain('No saved flashcard decks match "econ"')
  })

  it("lists topic board notes by their text ids, telling the user to delete a note on its board", async () => {
    const noteSummary = { total: 1, items: [], sqlTools: [{ key: "topicNotes", label: "Topic board notes", count: 1, href: "/practice/debates?section=topics", restorable: false }] }
    const fetchMock = vi.fn(async (url: string) => {
      if (url === "/api/settings/saved-data/more/topicNotes") {
        return {
          ok: true,
          json: async () => ({ items: [{ id: "a1b2-c3", title: "Evidence: Rail costs · Tariffs", updatedAt: "2026-12-01T00:00:00.000Z", href: "/practice/debates?section=topics&topic=Tariffs" }], hasMore: false, deletable: false }),
        }
      }
      return { ok: true, json: async () => noteSummary }
    })
    vi.stubGlobal("fetch", fetchMock)
    const host = await mount()
    const tableExport = host.querySelector('a[aria-label="Export Topic board notes as JSON"]')!
    expect(tableExport.getAttribute("href")).toBe("/api/settings/saved-data?export=sql&key=topicNotes")
    expect(tableExport.getAttribute("title")).toContain("doesn't read these back yet")
    await act(async () => [...host.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === "Manage saved topic board notes")!.click())
    expect([...host.querySelectorAll("a")].find((a) => a.textContent === "Evidence: Rail costs · Tariffs")!.getAttribute("href")).toBe("/practice/debates?section=topics&topic=Tariffs")
    expect(host.querySelector('a[aria-label="Export Evidence: Rail costs · Tariffs as JSON"]')!.getAttribute("href")).toBe("/api/settings/saved-data/more/topicNotes?id=a1b2-c3")
    expect(host.textContent).toContain("To remove a topic board note, open its board and use Delete on the note.")
    expect(host.textContent).not.toContain("open them in their tool")
  })

  it("builds More saved work list URLs under their own base", async () => {
    const { manageListUrl, MORE_SAVED_WORK_BASE } = await import("../../../src/components/settings/sections/SavedDataSection")
    expect(manageListUrl("quickCards", 25, " heg ", MORE_SAVED_WORK_BASE)).toBe("/api/settings/saved-data/more/quickCards?offset=25&q=heg")
    expect(manageListUrl("flows", 0, "")).toBe("/api/settings/saved-data/flows")
  })

  describe("Tool data → Manage", () => {
    const toolSummary = {
      total: 2,
      items: [{ key: "docs", label: "Documents", count: 0 }],
      tools: [{ collection: "judgeProfiles", label: "Judge Profiles", count: 2, href: "/research" }],
    }

    it("lists a tool's records read-only from the Tool data route, with open and per-record export links", async () => {
      const fetchMock = vi.fn(async (url: string) => {
        if (url === "/api/settings/saved-data/tools/judgeProfiles") {
          return {
            ok: true,
            json: async () => ({ items: [{ id: 7, title: "Judge Lee", updatedAt: "2026-11-01T00:00:00.000Z", href: "/research" }], hasMore: false, deletable: false }),
          }
        }
        return { ok: true, json: async () => toolSummary }
      })
      vi.stubGlobal("fetch", fetchMock)
      const host = await mount()
      const list = host.querySelector('dl[aria-label="Tool data"]')!
      expect(list).not.toBeNull()
      const manage = [...list.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === "Manage saved Judge Profiles data")!
      expect(manage.getAttribute("aria-expanded")).toBe("false")
      await act(async () => manage.click())
      expect(fetchMock).toHaveBeenCalledWith("/api/settings/saved-data/tools/judgeProfiles")
      expect(manage.textContent).toBe("Hide")
      expect(manage.getAttribute("aria-expanded")).toBe("true")
      expect([...host.querySelectorAll("a")].find((a) => a.textContent === "Judge Lee")!.getAttribute("href")).toBe("/research")
      const exportLink = host.querySelector('a[aria-label="Export Judge Lee as JSON"]')!
      expect(exportLink.getAttribute("href")).toBe("/api/settings/saved-data/tools/judgeProfiles?id=7")
      expect(exportLink.hasAttribute("download")).toBe(true)
      expect([...host.querySelectorAll("button")].some((b) => b.textContent === "Delete")).toBe(false)
      expect(host.textContent).toContain("To remove Judge Profiles records, open Judge Profiles")
      await act(async () => manage.click())
      expect(host.textContent).not.toContain("Judge Lee")
    })

    it("searches a tool's records on the server", async () => {
      const fetchMock = vi.fn(async (url: string) => {
        if (url.startsWith("/api/settings/saved-data/tools/judgeProfiles")) return { ok: true, json: async () => ({ items: [], hasMore: false, deletable: false }) }
        return { ok: true, json: async () => toolSummary }
      })
      vi.stubGlobal("fetch", fetchMock)
      const host = await mount()
      await act(async () => [...host.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === "Manage saved Judge Profiles data")!.click())
      const input = host.querySelector<HTMLInputElement>('input[aria-label="Search saved judge profiles by title"]')!
      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!
        setter.call(input, "lee")
        input.dispatchEvent(new Event("input", { bubbles: true }))
      })
      await act(async () => input.form!.requestSubmit())
      expect(fetchMock).toHaveBeenCalledWith("/api/settings/saved-data/tools/judgeProfiles?q=lee")
      expect(host.textContent).toContain('No saved judge profiles match "lee"')
    })

    it("shows a retry when a tool's records fail to load", async () => {
      let fail = true
      const fetchMock = vi.fn(async (url: string) => {
        if (url.startsWith("/api/settings/saved-data/tools/")) {
          if (fail) return { ok: false, status: 500, json: async () => ({}) }
          return { ok: true, json: async () => ({ items: [{ id: 1, title: "Judge Kim", updatedAt: "2026-11-01T00:00:00.000Z", href: "/research" }], hasMore: false, deletable: false }) }
        }
        return { ok: true, json: async () => toolSummary }
      })
      vi.stubGlobal("fetch", fetchMock)
      const host = await mount()
      await act(async () => [...host.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === "Manage saved Judge Profiles data")!.click())
      expect(host.textContent).toContain("Couldn't load judge profiles.")
      fail = false
      await act(async () => [...host.querySelectorAll("button")].find((b) => b.textContent === "Try again")!.click())
      expect(host.textContent).toContain("Judge Kim")
    })

    it("offers no Manage toggle for a tool with no records, and builds list URLs under the Tool data base", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ...toolSummary, tools: [{ collection: "pinnedDebates", label: "Pinned Debates", count: 0 }] }) }),
      )
      const host = await mount()
      expect(host.querySelector('dl[aria-label="Tool data"] button')).toBeNull()
      const { manageListUrl, TOOL_DATA_BASE, removeToolDataHint } = await import("../../../src/components/settings/sections/SavedDataSection")
      expect(manageListUrl("pinnedDebates", 25, " r1 ", TOOL_DATA_BASE)).toBe("/api/settings/saved-data/tools/pinnedDebates?offset=25&q=r1")
      expect(removeToolDataHint("Pinned Debates")).toContain("open Pinned Debates")
    })
  })
})

describe("SavedDataSection ?manage= deep link", () => {
  const summary = {
    total: 5,
    items: [
      { key: "docs", label: "Documents", count: 2 },
      { key: "flows", label: "Flows", count: 0 },
    ],
    sqlTools: [{ key: "learnDecks", label: "Flashcard decks", count: 2 }],
    tools: [{ collection: "flowSummaries", label: "Speech Summaries", count: 1 }],
  }
  const listed = (url: string) => ({
    ok: true,
    json: async () =>
      url === "/api/settings/saved-data"
        ? summary
        : { items: [{ id: "r1", title: `Row from ${url}`, updatedAt: "2024-01-01T00:00:00.000Z", href: null }], hasMore: false, deletable: false },
  })

  it("opens the named Tool data collection's list once the counts load", async () => {
    const fetchMock = vi.fn(async (url: string) => listed(url))
    vi.stubGlobal("fetch", fetchMock)
    const host = await mount("tools:flowSummaries")
    expect(fetchMock).toHaveBeenCalledWith("/api/settings/saved-data/tools/flowSummaries")
    const toggle = host.querySelector('button[aria-label="Hide saved Speech Summaries data"]')
    expect(toggle?.getAttribute("aria-expanded")).toBe("true")
    expect(host.querySelector("[data-saved-data-manage-missing]")).toBeNull()
  })

  it("opens a More saved work table and a work kind the same way", async () => {
    let fetchMock = vi.fn(async (url: string) => listed(url))
    vi.stubGlobal("fetch", fetchMock)
    await mount("more:learnDecks")
    expect(fetchMock).toHaveBeenCalledWith("/api/settings/saved-data/more/learnDecks")
    document.body.innerHTML = ""
    fetchMock = vi.fn(async (url: string) => listed(url))
    vi.stubGlobal("fetch", fetchMock)
    await mount("docs")
    expect(fetchMock).toHaveBeenCalledWith("/api/settings/saved-data/docs")
  })

  it("says nothing is saved for an empty, unknown or malformed target, and opens no list", async () => {
    for (const manage of ["flows", "tools:debateVideoFavorites", "more:nope", "admin:docs"]) {
      document.body.innerHTML = ""
      const fetchMock = vi.fn(async (url: string) => listed(url))
      vi.stubGlobal("fetch", fetchMock)
      const host = await mount(manage)
      expect(host.querySelector("[data-saved-data-manage-missing]")?.textContent).toContain("Nothing from that tool")
      // Only the counts and Recent work are fetched — no Manage list.
      expect(fetchMock.mock.calls.map(([url]) => url).sort()).toEqual([
        "/api/settings/saved-data",
        "/api/settings/saved-data/recent",
      ])
    }
  })

  it("leaves every list closed without a manage value", async () => {
    const fetchMock = vi.fn(async (url: string) => listed(url))
    vi.stubGlobal("fetch", fetchMock)
    const host = await mount()
    expect(fetchMock).toHaveBeenCalledTimes(2) // the counts and Recent work only
    expect(fetchMock).not.toHaveBeenCalledWith(expect.stringContaining("/tools/"))
    expect(host.querySelector("[data-saved-data-manage-missing]")).toBeNull()
  })
})

describe("hasSavedDataManageList", () => {
  it("needs a listable row with records", async () => {
    const { hasSavedDataManageList } = await import("../../../src/components/settings/sections/SavedDataSection")
    const summary = {
      total: 3,
      items: [{ key: "docs", label: "Documents", count: 1 }, { key: "notListable", label: "X", count: 4 }],
      tools: [{ collection: "flowKeymap", label: "Shortcuts", count: 0 }],
    }
    expect(hasSavedDataManageList(summary, { section: "items", key: "docs" })).toBe(true)
    expect(hasSavedDataManageList(summary, { section: "items", key: "notListable" })).toBe(false)
    expect(hasSavedDataManageList(summary, { section: "tools", key: "flowKeymap" })).toBe(false)
    expect(hasSavedDataManageList(summary, { section: "more", key: "learnDecks" })).toBe(false)
  })
})
