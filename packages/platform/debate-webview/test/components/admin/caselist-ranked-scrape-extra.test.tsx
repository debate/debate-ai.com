/** @vitest-environment jsdom */
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test"

import { CaselistRankedScrapePanel } from "../../../src/components/admin/data/CaselistRankedScrapePanel"
import { bodyText, button, cleanup, clickAsync, flush, installDomShims, mockFetch, mount } from "../../helpers/dom"
import type { FetchCall } from "../../helpers/dom"

const QUEUE = "/api/admin/caselist-ranked-scrape"
const SYNC = "/api/admin/caselist-team-sync"

const teams = [
  { dataset: "hscx", school: "Walter Payton", team: "Bernstein & Rosen", rank: 1 },
  { dataset: "custom", school: "Harker", team: "Kim & Lee", rank: 2 },
]

function skipLongWaits() {
  const real = globalThis.setTimeout
  vi.spyOn(globalThis, "setTimeout").mockImplementation(((fn: () => void, ms?: number, ...rest: unknown[]) => {
    return real(fn as TimerHandler, ms && ms >= 2000 ? 0 : ms, ...(rest as []))
  }) as unknown as typeof setTimeout)
}

const queue = (extra: Record<string, unknown> = {}) => ({ configured: true, season: 2026, remaining: 2, skipped: 0, teams, ...extra })

beforeAll(installDomShims)
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe("CaselistRankedScrapePanel extra paths", () => {
  it("stays idle when the queue request is rejected or fails", async () => {
    mockFetch([{ method: "GET", match: QUEUE, respond: { error: "no" }, status: 500 }])
    mount(<CaselistRankedScrapePanel />)
    await flush()
    expect(button("Start scrape").disabled).toBe(true)
    cleanup()
    globalThis.fetch = vi.fn().mockRejectedValue(new Error("offline")) as unknown as typeof fetch
    mount(<CaselistRankedScrapePanel />)
    await flush()
    expect(button("Start scrape").disabled).toBe(true)
  })

  it("does nothing when started with an empty queue", async () => {
    const { calls } = mockFetch([{ method: "GET", match: QUEUE, respond: queue({ remaining: 1, teams: [] }) }])
    mount(<CaselistRankedScrapePanel />)
    await flush()
    await clickAsync(button("Start scrape"))
    expect(calls.some((call) => call.method === "POST")).toBe(false)
  })

  it("aborts the run with the server's message on 401 and a status fallback on 503", async () => {
    mockFetch([
      { method: "GET", match: QUEUE, respond: queue() },
      { method: "POST", match: SYNC, respond: { error: "Not an admin" }, status: 401 },
    ])
    mount(<CaselistRankedScrapePanel />)
    await flush()
    await clickAsync(button("Start scrape"))
    await flush(4)
    expect(bodyText()).toContain("Not an admin")
    expect(button("Start scrape").disabled).toBe(false)
    cleanup()

    mockFetch([
      { method: "GET", match: QUEUE, respond: queue() },
      { method: "POST", match: SYNC, respond: new Response("down", { status: 503 }) },
    ])
    mount(<CaselistRankedScrapePanel />)
    await flush()
    await clickAsync(button("Start scrape"))
    await flush(4)
    expect(bodyText()).toContain("HTTP 503")
  })

  it("shows a non-Error failure as text", async () => {
    mockFetch([{ method: "GET", match: QUEUE, respond: queue() }])
    mount(<CaselistRankedScrapePanel />)
    await flush()
    globalThis.fetch = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === "POST") throw "socket closed"
      return new Response(JSON.stringify(queue()))
    }) as unknown as typeof fetch
    await clickAsync(button("Start scrape"))
    await flush(4)
    expect(bodyText()).toContain("socket closed")
  })

  it("logs a failed team and carries on, labelling unknown datasets by their key", async () => {
    const bodies: Array<{ action: string; school?: string }> = []
    mockFetch([
      { method: "GET", match: QUEUE, respond: queue() },
      {
        method: "POST",
        match: SYNC,
        respond: (call: FetchCall) => {
          const body = call.body as { action: string; school?: string }
          bodies.push(body)
          if (body.school === "Walter Payton") return new Response(JSON.stringify({ error: "Bad team" }), { status: 400 })
          return new Response("not json", { status: 500 })
        },
      },
    ])
    mount(<CaselistRankedScrapePanel />)
    await flush()
    await clickAsync(button("Start scrape"))
    await flush(6)
    expect(bodies).toHaveLength(2)
    expect(bodyText()).toContain("#1 HS Policy Walter Payton Bernstein & Rosen — Bad team")
    expect(bodyText()).toContain("#2 custom Harker Kim & Lee — HTTP 500")
  })

  it("waits out a download rate limit once, then logs files that still fail", async () => {
    skipLongWaits()
    const files: string[] = []
    let first = true
    mockFetch([
      { method: "GET", match: QUEUE, respond: queue({ remaining: 1, teams: [teams[0]] }) },
      {
        method: "POST",
        match: SYNC,
        respond: (call: FetchCall) => {
          const body = call.body as { action: string; path?: string }
          if (body.action === "pages") return { pages: [{}], pendingFiles: ["a/b/one.docx", "plain.docx", "a/b/two.docx"] }
          files.push(body.path!)
          if (body.path === "a/b/one.docx" && first) {
            first = false
            return new Response(JSON.stringify({}), { status: 429 })
          }
          if (body.path === "plain.docx") return new Response(JSON.stringify({ error: "disk full" }), { status: 500 })
          if (body.path === "a/b/two.docx") return new Response("bad", { status: 502 })
          return {}
        },
      },
    ])
    mount(<CaselistRankedScrapePanel />)
    await flush()
    await clickAsync(button("Start scrape"))
    await flush(12)
    expect(files).toEqual(["a/b/one.docx", "a/b/one.docx", "plain.docx", "a/b/two.docx"])
    expect(bodyText()).toContain("plain.docx failed: disk full")
    expect(bodyText()).toContain("two.docx failed: HTTP 502")
  })

  it("stops after the current file when Stop is pressed", async () => {
    skipLongWaits()
    const posts: string[] = []
    let stop: (() => void) | undefined
    mockFetch([
      { method: "GET", match: QUEUE, respond: queue() },
      {
        method: "POST",
        match: SYNC,
        respond: (call: FetchCall) => {
          const body = call.body as { action: string; school?: string }
          posts.push(`${body.action}:${body.school ?? ""}`)
          stop?.()
          return { pages: [{}], pendingFiles: ["x/one.docx", "x/two.docx"] }
        },
      },
    ])
    mount(<CaselistRankedScrapePanel />)
    await flush()
    stop = () => {
      const stopButton = [...document.querySelectorAll("button")].find((b) => b.textContent === "Stop")
      stopButton?.click()
    }
    await clickAsync(button("Start scrape"))
    await flush(10)
    expect(posts.filter((entry) => entry.startsWith("pages"))).toHaveLength(1)
    expect(button("Start scrape").disabled).toBe(false)
  })

  it("reports a failed pause or resume, with the in-flight team shown", async () => {
    const hourly = {
      teamsPerRun: 50,
      paused: true,
      running: false,
      inFlight: { school: "Harker", team: "Kim & Lee" },
      remaining: 3,
      lastRun: null,
    }
    mockFetch([
      { method: "GET", match: QUEUE, respond: queue({ hourly }) },
      { method: "POST", match: QUEUE, respond: {}, status: 500 },
    ])
    mount(<CaselistRankedScrapePanel />)
    await flush()
    expect(bodyText()).toContain("finishing Harker Kim & Lee")
    await clickAsync(button("Resume hourly"))
    await flush(3)
    expect(bodyText()).toContain("Could not resume the hourly scrape: HTTP 500")
    cleanup()

    globalThis.fetch = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === "POST") throw "blocked"
      return new Response(JSON.stringify(queue({ hourly: { ...hourly, paused: false, inFlight: null } })))
    }) as unknown as typeof fetch
    mount(<CaselistRankedScrapePanel />)
    await flush()
    await clickAsync(button("Pause hourly"))
    await flush(3)
    expect(bodyText()).toContain("Could not pause the hourly scrape: blocked")
  })
})
