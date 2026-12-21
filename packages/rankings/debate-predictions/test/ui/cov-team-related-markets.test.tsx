// @vitest-environment jsdom
/**
 * @fileoverview Render tests for `TeamRelatedMarkets`: loading, error, empty,
 * and populated states of the team-profile markets section.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import { TeamRelatedMarkets } from "../../src/ui/TeamRelatedMarkets"
import { bodyText, cleanup, flush, mount } from "../helpers/dom"
import type { PredictionBoardResponse, PredictionMarket } from "../../src/types"

const api = vi.hoisted(() => ({ fetchBoard: vi.fn() }))
vi.mock("../../src/client", () => ({
  fetchPredictionBoard: api.fetchBoard,
  placeBet: vi.fn(),
  resolveMarket: vi.fn(),
}))

const HASH = "abcdef0123456789abcdef"

const ratingMarket = (over: Partial<PredictionMarket> = {}): PredictionMarket => ({
  id: "rating-1",
  title: "Will Falk & Sabnani's rating rise?",
  kind: "rating",
  status: "open",
  currency: "play",
  closesAt: Math.floor(Date.now() / 1000) + 86400,
  description: "",
  createdAt: 0,
  creator: null,
  resolvedAt: null,
  preset: null,
  volume: 0,
  liquidity: 100,
  outcomes: [
    { id: "yes", label: "Yes", price: 0.5, shares: 0 },
    { id: "no", label: "No", price: 0.5, shares: 0 },
  ],
  positions: [],
  canResolve: false,
  resolvedOutcome: null,
  payout: null,
  resolutionNote: null,
  source: { type: "rating", dataset: "hspf", hash: HASH, name: "Falk & Sabnani", school: "Strake", baseline: 50 },
  ...over,
})

const board = (markets: PredictionMarket[]): PredictionBoardResponse => ({
  viewer: null,
  currency: "play",
  wallet: { balance: 100, grantedAt: 0, currency: "play" },
  topUps: [],
  topUpsEnabled: false,
  markets,
  leaders: [],
})

beforeEach(() => {
  api.fetchBoard.mockReset()
})
afterEach(cleanup)

describe("TeamRelatedMarkets", () => {
  it("renders nothing and never fetches without hashes", async () => {
    const view = mount(<TeamRelatedMarkets hashes={[]} />)
    await flush()
    expect(view.container.innerHTML).toBe("")
    expect(api.fetchBoard).not.toHaveBeenCalled()
  })

  it("shows a 'no markets' note instead of nothing when asked to, with or without hashes", async () => {
    api.fetchBoard.mockResolvedValue(board([ratingMarket({ id: "other", source: { type: "manual" } })]));
    const view = mount(<TeamRelatedMarkets hashes={[HASH]} teamName="Falk & Sabnani" showEmpty />);
    await flush();
    expect(view.container.querySelector("h2")?.textContent).toContain("Prediction markets");
    expect(bodyText()).toContain("No prediction markets about Falk & Sabnani are open right now.");
    expect(view.container.querySelector('a[href="/practice/predictions"]')).not.toBeNull();
    cleanup();

    const none = mount(<TeamRelatedMarkets hashes={[]} showEmpty />);
    await flush();
    expect(bodyText()).toContain("No prediction markets about this team are open right now.");
    expect(none.container.querySelector("h2")).not.toBeNull();
  });

  it("shows a busy placeholder while the board loads", async () => {
    api.fetchBoard.mockReturnValue(new Promise(() => {}))
    const view = mount(<TeamRelatedMarkets hashes={[HASH]} />)
    await flush(1)
    expect(view.container.querySelector("[aria-busy=true]")?.textContent).toContain("Loading prediction markets")
  })

  it("lists the team's markets under a heading naming the team", async () => {
    api.fetchBoard.mockResolvedValue(board([ratingMarket(), ratingMarket({ id: "other", source: { type: "manual" } })]))
    const view = mount(<TeamRelatedMarkets hashes={[HASH.toUpperCase()]} teamName="  Falk & Sabnani " className="mt-4" />)
    await flush()
    expect(view.container.querySelector("h2")?.textContent).toContain("Prediction markets")
    expect(bodyText()).toContain("Markets about Falk & Sabnani:")
    expect(view.container.querySelectorAll("article")).toHaveLength(1)
    expect(view.container.querySelector("section")?.className).toContain("mt-4")
    expect(view.container.querySelector('a[href="/practice/predictions"]')).not.toBeNull()
  })

  it("lists the team's 'will it win this major' markets beside its rating market", async () => {
    const win = ratingMarket({
      id: "preset:win:glenbrooks:hspf:abcdef0123456789",
      title: "Will Falk & Sabnani (Strake) win Glenbrooks Public Forum?",
      kind: "tournament",
      source: { type: "major", dataset: "hspf", tournament: "glenbrooks", year: 2026, hash: HASH, name: "Falk & Sabnani", school: "Strake" },
    })
    api.fetchBoard.mockResolvedValue(board([win, ratingMarket()]))
    const view = mount(<TeamRelatedMarkets hashes={[HASH]} teamName="Falk & Sabnani" />)
    await flush()
    expect(view.container.querySelectorAll("article")).toHaveLength(2)
    expect(bodyText()).toContain("win Glenbrooks Public Forum?")
    expect(bodyText()).toContain("whether they win each upcoming major")
  })

  it("falls back to 'this team' when no name is given", async () => {
    api.fetchBoard.mockResolvedValue(board([ratingMarket()]))
    mount(<TeamRelatedMarkets hashes={[HASH]} teamName="   " />)
    await flush()
    expect(bodyText()).toContain("Markets about this team:")
  })

  it("renders nothing when no market concerns the team", async () => {
    api.fetchBoard.mockResolvedValue(board([ratingMarket({ source: { type: "manual" } })]))
    const view = mount(<TeamRelatedMarkets hashes={[HASH]} />)
    await flush()
    expect(view.container.innerHTML).toBe("")
  })

  it("shows the server's message when the board cannot load", async () => {
    api.fetchBoard.mockRejectedValue(new Error("Board is down."))
    const view = mount(<TeamRelatedMarkets hashes={[HASH]} />)
    await flush()
    expect(view.container.textContent).toBe("Board is down.")
  })

  it("uses a generic message for a non-Error failure", async () => {
    api.fetchBoard.mockRejectedValue("boom")
    mount(<TeamRelatedMarkets hashes={[HASH]} />)
    await flush()
    expect(bodyText()).toBe("Could not load prediction markets.")
  })

  it("refetches when the hashes change", async () => {
    api.fetchBoard.mockResolvedValue(board([ratingMarket()]))
    const view = mount(<TeamRelatedMarkets hashes={[HASH]} />)
    await flush()
    view.rerender(<TeamRelatedMarkets hashes={["ffff0000ffff0000"]} />)
    await flush()
    expect(api.fetchBoard).toHaveBeenCalledTimes(2)
    expect(view.container.innerHTML).toBe("")
  })
})
