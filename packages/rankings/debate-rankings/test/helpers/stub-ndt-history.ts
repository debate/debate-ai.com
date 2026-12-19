/**
 * Stubs `fetch` so `loadNdtHistory` can resolve without a Worker.
 * Runtime is D1-only; package tests use the seed JSON as the API body.
 */
import { vi } from "vite-plus/test"
import type { NdtSchoolHistory } from "../../src/sync/ndt-school-history"
import { resetNdtHistoryForTests } from "../../src/leaderboard/profile/ndtHistory"
import bundled from "../../data/ndt-school-history.json"

const schools = bundled as NdtSchoolHistory[]

/** Clears the history cache and stubs `/api/rankings/ndt-history` with seed JSON. */
export function stubNdtHistoryApi(override: NdtSchoolHistory[] = schools): void {
  resetNdtHistoryForTests()
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes("/api/rankings/ndt-history")) {
        return new Response(JSON.stringify({ source: "database", schools: override }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      }
      return new Response("not found", { status: 404 })
    }),
  )
}

/** Clears the history cache and removes the fetch stub. */
export function unstubNdtHistoryApi(): void {
  resetNdtHistoryForTests()
  vi.unstubAllGlobals()
}
