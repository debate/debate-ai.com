/** @vitest-environment jsdom */
/**
 * @fileoverview Settings → Recent work: parsing the route's body, the short
 * "when" label, and rendering the merged list (or nothing).
 */
import { act } from "react"
import { createRoot } from "react-dom/client"
import { afterEach, describe, expect, it, vi } from "vitest"
import { formatRecentWhen, parseRecentWork, RecentWork, RECENT_WORK_URL } from "../../../src/components/settings/sections/RecentWork"

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

afterEach(() => {
  document.body.innerHTML = ""
  vi.unstubAllGlobals()
})

async function mount() {
  const host = document.createElement("div")
  document.body.appendChild(host)
  await act(async () => createRoot(host).render(<RecentWork />))
  return host
}

describe("parseRecentWork", () => {
  it("keeps well-formed rows and drops the rest", () => {
    expect(
      parseRecentWork({
        items: [
          { kind: "docs", id: 1, title: "Aff case", updatedAt: "2024-01-01T00:00:00.000Z", href: "/reason-editor?doc=1" },
          { kind: "passwords", id: 2, title: "x", updatedAt: "2024-01-01T00:00:00.000Z", href: null },
          { key: "docs", label: "Documents", count: 2 },
          null,
        ],
      }),
    ).toEqual([{ kind: "docs", id: 1, title: "Aff case", updatedAt: "2024-01-01T00:00:00.000Z", href: "/reason-editor?doc=1" }])
  })

  it("only keeps same-site links", () => {
    const [row] = parseRecentWork({ items: [{ kind: "flows", id: 3, title: "F", updatedAt: "2024-01-01", href: "https://evil.example" }] })
    expect(row.href).toBeNull()
  })

  it("returns an empty list for any other body", () => {
    expect(parseRecentWork(null)).toEqual([])
    expect(parseRecentWork({ items: "nope" })).toEqual([])
    expect(parseRecentWork({ total: 3 })).toEqual([])
  })
})

describe("formatRecentWhen", () => {
  const now = new Date(2024, 5, 15, 12)
  it("says Today, Yesterday and N days ago within a week", () => {
    expect(formatRecentWhen(new Date(2024, 5, 15, 1).toISOString(), now)).toBe("Today")
    expect(formatRecentWhen(new Date(2024, 5, 14, 23).toISOString(), now)).toBe("Yesterday")
    expect(formatRecentWhen(new Date(2024, 5, 11).toISOString(), now)).toBe("4 days ago")
  })

  it("falls back to a date, and to nothing for garbage", () => {
    expect(formatRecentWhen(new Date(2024, 0, 2).toISOString(), now)).not.toMatch(/ago|Today|Yesterday/)
    expect(formatRecentWhen("not a date", now)).toBe("")
  })
})

describe("RecentWork", () => {
  it("lists recent items linked to their tools", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        items: [
          { kind: "practiceRounds", id: 4, title: "Tariffs", updatedAt: new Date().toISOString(), href: "/practice/versus-ai?debate=4" },
          { kind: "flows", id: 5, title: "Octos flow", updatedAt: new Date().toISOString(), href: "/debate?flowId=5" },
        ],
      }),
    })
    vi.stubGlobal("fetch", fetchMock)
    const host = await mount()
    expect(fetchMock).toHaveBeenCalledWith(RECENT_WORK_URL)
    expect(host.textContent).toContain("Recent work")
    const links = [...host.querySelectorAll('ul[aria-label="Recent work"] a')].map((a) => [a.textContent, a.getAttribute("href")])
    expect(links).toEqual([
      ["Tariffs", "/practice/versus-ai?debate=4"],
      ["Octos flow", "/debate?flowId=5"],
    ])
    expect(host.querySelector('[aria-label="Practice debate"]')).not.toBeNull()
  })

  it("renders nothing when empty or on failure", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ items: [] }) }))
    expect((await mount()).textContent).toBe("")
    document.body.innerHTML = ""
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 500, json: async () => ({}) }))
    expect((await mount()).textContent).toBe("")
  })
})
