// @vitest-environment jsdom
/**
 * @fileoverview `?strategy=` deep links into the Scout-to-Strategy panel's
 * recommendation history — the link Settings → More saved work → **Manage**
 * puts on each saved strategy (`saved_strategy_recommendations`, whose
 * `client_id` is the recommendation's `id`). The named recommendation is
 * outlined, marked `aria-current` and scrolled into view (also when it only
 * arrives with the account merge); an id that isn't on this device shows a
 * note instead.
 */

import { createElement } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import type { StrategyRecommendationRecord } from "../src/state/strategyRecommendations"
import {
  buildStrategyRecommendationOpenHref,
  STRATEGY_RECOMMENDATION_LINK_PARAM,
  STRATEGY_RECOMMENDATIONS_PAGE_HREF,
} from "../src/state/savedStrategyRecommendations"
import { cleanup, flush, mount } from "./dom-helpers"

const nav = vi.hoisted(() => ({ params: new URLSearchParams() }))
vi.mock("next/navigation", () => ({ useSearchParams: () => nav.params }))
vi.mock("../src/ui/primitives/select", () => import("./select-mock"))

const account = vi.hoisted(() => ({
  records: null as StrategyRecommendationRecord[] | null,
  /** When set, the account load returns this promise instead of `records` (to hold the merge open). */
  load: null as (() => Promise<StrategyRecommendationRecord[] | null>) | null,
}))
vi.mock("../src/round/strategy-recommendations-client", () => ({
  loadSavedStrategyRecommendations: vi.fn(async () => {
    const recommendations = await (account.load ? account.load() : account.records)
    return recommendations && { recommendations, accountId: "alex" }
  }),
  saveStrategyRecommendationToAccount: vi.fn(async () => undefined),
  deleteSavedStrategyRecommendationFromAccount: vi.fn(async () => undefined),
}))

const record = (id: string, matchupId = "round-1", generatedAt = 1): StrategyRecommendationRecord => ({
  id,
  matchupId,
  recommendation: {
    recommendedCase: { name: `Case for ${id}`, argumentTags: ["framework"], overlapScore: 1 },
    caseRankings: [{ name: `Case for ${id}`, argumentTags: ["framework"], overlapScore: 1 }],
    judgeAdaptationNotes: [],
    riskLevel: "low",
    riskFactors: [],
  } as unknown as StrategyRecommendationRecord["recommendation"],
  generatedAt,
})

const scrolled: Element[] = []

async function open(search: string, local: StrategyRecommendationRecord[]) {
  localStorage.setItem("strategyRecommendations", JSON.stringify(local))
  nav.params = new URLSearchParams(search)
  const { StrategyPanel } = await import("../src/panels/StrategyPanel")
  await mount(createElement(StrategyPanel))
  await flush(5)
}

/** The history card for recommendation `id`, found by its recommended case's name. */
const card = (id: string) =>
  [...document.querySelectorAll<HTMLDivElement>("div.rounded-lg")].find((div) =>
    div.textContent?.includes(`Case for ${id} (overlap score`),
  ) ?? null

const linkedNote = () =>
  [...document.querySelectorAll('[role="status"]')].find((el) => el.textContent?.includes("linked strategy")) ?? null

beforeEach(() => {
  localStorage.clear()
  vi.resetModules()
  account.records = null
  account.load = null
  scrolled.length = 0
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled.push(this)
  }
})

afterEach(() => cleanup())

describe("buildStrategyRecommendationOpenHref", () => {
  it("links to the strategy tab with the recommendation's id", () => {
    expect(STRATEGY_RECOMMENDATIONS_PAGE_HREF).toBe("/research?section=strategy")
    expect(STRATEGY_RECOMMENDATION_LINK_PARAM).toBe("strategy")
    expect(buildStrategyRecommendationOpenHref("rec-1")).toBe("/research?section=strategy&strategy=rec-1")
    expect(buildStrategyRecommendationOpenHref("a b&c")).toBe("/research?section=strategy&strategy=a%20b%26c")
  })
})

describe("StrategyPanel ?strategy= deep link", () => {
  it("outlines, marks and scrolls to the linked recommendation only", async () => {
    await open("section=strategy&strategy=b", [record("a", "round-1", 3), record("b", "round-1", 2), record("c", "round-2", 1)])
    const linked = card("b")!
    expect(linked.getAttribute("aria-current")).toBe("true")
    expect(linked.hasAttribute("data-linked")).toBe(true)
    expect(linked.className).toContain("ring-2")
    expect(scrolled).toEqual([linked])
    for (const other of [card("a")!, card("c")!]) {
      expect(other.hasAttribute("aria-current")).toBe(false)
      expect(other.className).not.toContain("ring-2")
    }
    expect(linkedNote()).toBeNull()
  })

  it("decodes an id with spaces and symbols and ignores surrounding blanks", async () => {
    await open("strategy=%20a%20b%26c%20", [record("a b&c")])
    expect(card("a b&c")!.getAttribute("aria-current")).toBe("true")
  })

  it("finds a recommendation that only arrives with the account merge", async () => {
    account.records = [record("remote", "round-9", 5)]
    await open("strategy=remote", [record("a")])
    const linked = card("remote")!
    expect(linked.getAttribute("aria-current")).toBe("true")
    expect(scrolled).toEqual([linked])
    expect(linkedNote()).toBeNull()
  })

  it("says so when the linked recommendation isn't on this device", async () => {
    await open("strategy=gone", [record("a")])
    expect(linkedNote()?.textContent).toContain("The linked strategy isn't on this device")
    expect(card("a")!.hasAttribute("aria-current")).toBe(false)
    expect(scrolled).toEqual([])
  })

  it("does nothing without the param, or with a blank one", async () => {
    await open("section=strategy", [record("a")])
    expect(document.querySelector('[aria-current="true"]')).toBeNull()
    expect(linkedNote()).toBeNull()
    cleanup()
    await open("strategy=%20%20", [record("a")])
    expect(document.querySelector('[aria-current="true"]')).toBeNull()
    expect(linkedNote()).toBeNull()
    expect(scrolled).toEqual([])
  })
})

describe("StrategyPanel ?strategy= deep link while the account merge runs", () => {
  /** Holds the account load open until `resolve` / `reject` is called. */
  function holdAccount() {
    let resolve!: (records: StrategyRecommendationRecord[] | null) => void
    let reject!: (error: Error) => void
    account.load = () =>
      new Promise((res, rej) => {
        resolve = res
        reject = rej
      })
    return {
      resolve: async (records: StrategyRecommendationRecord[] | null) => {
        resolve(records)
        await flush(5)
      },
      reject: async () => {
        reject(new Error("offline"))
        await flush(5)
      },
    }
  }

  it("says it is looking, not missing, until the merge brings the strategy in", async () => {
    const account = holdAccount()
    await open("strategy=late", [record("a")])
    expect(linkedNote()?.textContent).toBe("Looking for the linked strategy in your account…")
    expect(document.body.textContent).not.toContain("isn't on this device")
    await account.resolve([record("late")])
    const linked = card("late")!
    expect(linked.getAttribute("aria-current")).toBe("true")
    expect(scrolled).toEqual([linked])
    expect(linkedNote()).toBeNull()
  })

  it("shows no looking note when the linked strategy is already on this device", async () => {
    holdAccount()
    await open("strategy=a", [record("a")])
    expect(card("a")!.getAttribute("aria-current")).toBe("true")
    expect(linkedNote()).toBeNull()
  })

  it("says it isn't in the account either once a signed-in merge finds nothing", async () => {
    const account = holdAccount()
    await open("strategy=gone", [record("a")])
    await account.resolve([])
    expect(linkedNote()?.textContent).toBe(
      "The linked strategy isn't on this device or in your account. It may have been removed.",
    )
    expect(scrolled).toEqual([])
  })

  it("says the account couldn't be checked when signed out or the load fails", async () => {
    const signedOut = holdAccount()
    await open("strategy=gone", [record("a")])
    await signedOut.resolve(null)
    expect(linkedNote()?.textContent).toContain("your account couldn't be checked")
    cleanup()
    vi.resetModules()
    const failed = holdAccount()
    await open("strategy=gone", [record("a")])
    await failed.reject()
    expect(linkedNote()?.textContent).toContain("your account couldn't be checked")
  })
})
