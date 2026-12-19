// @vitest-environment jsdom
/**
 * @fileoverview Render tests for `PredictionMarketsPanel`: the load and error
 * states, the wallet block for each kind of viewer, the type filter, opening a
 * market, settled markets and the leaderboard.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import { PredictionMarketsPanel } from "../../src/ui/PredictionMarketsPanel"
import { bodyText, button, click, cleanup, flush, mount } from "../helpers/dom"
import type { PredictionBoardResponse, PredictionMarket } from "../../src/types"

const api = vi.hoisted(() => ({ fetchBoard: vi.fn(), fetchSources: vi.fn(), createMarket: vi.fn() }))
vi.mock("../../src/client", () => ({
  fetchPredictionBoard: api.fetchBoard,
  fetchPredictionSources: api.fetchSources,
  createMarket: api.createMarket,
  placeBet: vi.fn(),
  resolveMarket: vi.fn(),
  startPredictionTopUp: vi.fn(),
}))

const market = (over: Partial<PredictionMarket> = {}): PredictionMarket => ({
  id: "m1",
  title: "Who wins octas?",
  kind: "debate",
  status: "open",
  currency: "play",
  closesAt: Math.floor(Date.now() / 1000) + 3600,
  description: "",
  createdAt: 0,
  creator: null,
  resolvedAt: null,
  preset: null,
  volume: 0,
  liquidity: 100,
  outcomes: [
    { id: "o1", label: "Aff", price: 0.5, shares: 0 },
    { id: "o2", label: "Neg", price: 0.5, shares: 0 },
  ],
  positions: [],
  canResolve: false,
  resolvedOutcome: null,
  payout: null,
  resolutionNote: null,
  source: { type: "manual" },
  ...over,
})

const signedIn: PredictionBoardResponse["viewer"] = { id: "u1", name: "Me", imageUrl: null, isAnonymous: false }

const board = (over: Partial<PredictionBoardResponse> = {}): PredictionBoardResponse => ({
  viewer: signedIn,
  currency: "play",
  wallet: { balance: 1000, grantedAt: 0, currency: "play" },
  topUps: [],
  topUpsEnabled: false,
  markets: [],
  leaders: [],
  ...over,
})

const titles = () => Array.from(document.querySelectorAll("article h3")).map((el) => el.textContent)

beforeEach(() => {
  api.fetchBoard.mockReset().mockResolvedValue(board())
  api.fetchSources.mockReset().mockResolvedValue({ events: [] })
  api.createMarket.mockReset().mockResolvedValue({})
})
afterEach(cleanup)

describe("PredictionMarketsPanel", () => {
  it("shows a loading line, then the board", async () => {
    api.fetchBoard.mockReturnValue(new Promise(() => {}))
    mount(<PredictionMarketsPanel />)
    expect(bodyText()).toContain("Loading the markets…")
  })

  it("shows the load error with a retry that reloads", async () => {
    api.fetchBoard.mockRejectedValueOnce(new Error("Offline.")).mockResolvedValue(board())
    mount(<PredictionMarketsPanel />)
    await flush()
    expect(document.querySelector('[role="alert"]')?.textContent).toContain("Offline.")
    click(button("Try again"))
    await flush()
    expect(api.fetchBoard).toHaveBeenCalledTimes(2)
    expect(bodyText()).toContain("Your points")
  })

  it("uses a generic message for a non-Error load failure", async () => {
    api.fetchBoard.mockRejectedValue(null)
    mount(<PredictionMarketsPanel className="custom" />)
    await flush()
    const alert = document.querySelector('[role="alert"]')!
    expect(alert.textContent).toContain("Could not load the markets.")
    expect(alert.className).toContain("custom")
  })

  it("asks a signed-out viewer to sign in and offers no way to open a market", async () => {
    api.fetchBoard.mockResolvedValue(board({ viewer: null, wallet: null }))
    mount(<PredictionMarketsPanel />)
    await flush()
    expect(document.querySelector('a[href="/login"]')?.textContent).toBe("Sign in")
    expect(bodyText()).toContain("to get your 1,000 points")
    expect(bodyText()).toContain("Play money")
    expect(bodyText()).toContain("Real money")
    expect(() => button("Open a market")).toThrow()
    expect(bodyText()).toContain("No markets opened by members here yet.")
    expect(bodyText()).not.toContain("Open the first one.")
  })

  it("switches to real money and shows the $10 top-up", async () => {
    api.fetchBoard.mockImplementation(async (currency = "play") =>
      currency === "usd"
        ? board({
            currency: "usd",
            wallet: { balance: 1000, grantedAt: 0, currency: "usd" },
            topUps: [{ id: "usd-10", amountCents: 1000, label: "$10" }],
            topUpsEnabled: true,
          })
        : board(),
    )
    mount(<PredictionMarketsPanel />)
    await flush()
    click(button("Real money"))
    await flush()
    expect(api.fetchBoard).toHaveBeenCalledWith("usd")
    expect(bodyText()).toContain("Your wallet")
    expect(bodyText()).toContain("$10.00")
    expect(button("Add $10")).toBeTruthy()
  })

  it("tells a guest they can only watch", async () => {
    api.fetchBoard.mockResolvedValue(board({ viewer: { ...signedIn!, isAnonymous: true }, wallet: null }))
    mount(<PredictionMarketsPanel />)
    await flush()
    expect(bodyText()).toContain("Guest accounts can watch the markets.")
  })

  it("shows a signed-in viewer's balance and invites them to open a market", async () => {
    mount(<PredictionMarketsPanel />)
    await flush()
    expect(bodyText()).toContain("1,000 pts")
    expect(bodyText()).toContain("Buy shares in an outcome")
    expect(bodyText()).toContain("Open the first one.")
  })

  it("filters open markets by type and keeps site-opened presets out of the member list", async () => {
    api.fetchBoard.mockResolvedValue(
      board({
        markets: [
          market({ id: "a", title: "Debate market" }),
          market({ id: "b", title: "Tournament market", kind: "tournament" }),
          market({ id: "c", title: "Settled debate", status: "resolved", resolvedOutcome: "o1" }),
          market({
            id: "d",
            title: "Featured rating",
            kind: "rating",
            preset: { group: "top-teams", dataset: "hspf", tournament: null },
          }),
        ],
      }),
    )
    mount(<PredictionMarketsPanel />)
    await flush()
    expect(titles()).toContain("Debate market")
    expect(titles()).toContain("Tournament market")
    expect(titles()).toContain("Settled debate")
    expect(document.querySelector('[aria-label="Market type"] [aria-selected="true"]')?.textContent).toBe("All")

    const tabs = Array.from(document.querySelectorAll<HTMLElement>('[aria-label="Market type"] [role="tab"]'))
    click(tabs.find((tab) => tab.textContent === "Tournament winner")!)
    expect(titles()).toContain("Tournament market")
    expect(titles()).not.toContain("Debate market")
    expect(titles()).not.toContain("Settled debate")
    expect(document.querySelector('[aria-label="Market type"] [aria-selected="true"]')?.textContent).toBe("Tournament winner")

    click(tabs.find((tab) => tab.textContent === "All")!)
    expect(titles()).toContain("Debate market")
  })

  it("opens the new-market form and closes it on cancel", async () => {
    mount(<PredictionMarketsPanel />)
    await flush()
    click(button("Open a market"))
    expect(document.querySelector("form")).not.toBeNull()
    expect(() => button("Open a market")).toThrow()

    const cancel = button("Cancel")
    click(cancel)
    expect(document.querySelector("form")).toBeNull()
    expect(button("Open a market")).toBeTruthy()
  })

  it("lists settled markets and the leaderboard, marking the viewer", async () => {
    api.fetchBoard.mockResolvedValue(
      board({
        markets: [market({ id: "s", title: "Done deal", status: "void" })],
        leaders: [
          { id: "u2", name: "Zed", imageUrl: null, balance: 2500 },
          { id: "u1", name: "Me", imageUrl: null, balance: 1200 },
        ],
      }),
    )
    mount(<PredictionMarketsPanel />)
    await flush()
    expect(titles()).toContain("Done deal")
    const rows = Array.from(document.querySelectorAll("ol li")).map((li) => li.textContent)
    expect(rows).toHaveLength(2)
    expect(rows[0]).toContain("2,500 pts")
    expect(rows[1]).toContain("You")
    expect(rows[1]).toContain("1,200 pts")
    expect(rows[0]).not.toContain("You")
  })

  it("says so when nothing has settled and nobody has a wallet", async () => {
    mount(<PredictionMarketsPanel />)
    await flush()
    expect(bodyText()).toContain("Nothing has settled yet.")
    expect(bodyText()).toContain("No one has a wallet yet.")
  })
})
