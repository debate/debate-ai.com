// @vitest-environment jsdom
/**
 * @fileoverview Render tests for `MarketCard`: outcome rows, settled copy, the
 * bet form with its live quote, and the settle and void controls.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import { MarketCard } from "../../src/ui/MarketCard"
import { bodyText, button, change, cleanup, click, flush, mount, submit } from "../helpers/dom"
import type { PredictionMarket, PredictionWallet } from "../../src/types"

const api = vi.hoisted(() => ({ placeBet: vi.fn(), resolveMarket: vi.fn() }))
vi.mock("../../src/client", () => ({ placeBet: api.placeBet, resolveMarket: api.resolveMarket }))

const NOW = 1_800_000_000
const wallet: PredictionWallet = { balance: 200, grantedAt: 0, currency: "play" }

const market = (over: Partial<PredictionMarket> = {}): PredictionMarket => ({
  id: "m1",
  title: "Who wins octas?",
  kind: "debate",
  status: "open",
  currency: "play",
  closesAt: NOW + 3600,
  description: "Aff or Neg.",
  createdAt: 0,
  creator: { id: "u1", name: "Alex", imageUrl: null },
  resolvedAt: null,
  preset: null,
  volume: 120,
  liquidity: 100,
  outcomes: [
    { id: "o1", label: "Aff", price: 0.6, shares: 10 },
    { id: "o2", label: "Neg", price: 0.4, shares: 0 },
  ],
  positions: [],
  canResolve: false,
  resolvedOutcome: null,
  payout: null,
  resolutionNote: null,
  source: { type: "manual" },
  ...over,
})

const select = (id: string) => document.getElementById(id) as HTMLSelectElement
const stakeInput = () => document.getElementById("bet-stake-m1") as HTMLInputElement

let onChanged: ReturnType<typeof vi.fn<() => void>>

beforeEach(() => {
  onChanged = vi.fn<() => void>()
  api.placeBet.mockReset().mockResolvedValue({})
  api.resolveMarket.mockReset().mockResolvedValue({})
})
afterEach(cleanup)

describe("MarketCard", () => {
  it("shows the headline, source, creator, volume and outcome prices", () => {
    mount(<MarketCard market={market()} wallet={wallet} now={NOW} onChanged={onChanged} />)
    const text = bodyText()
    expect(text).toContain("Who wins octas?")
    expect(text).toContain("Aff or Neg.")
    expect(text).toContain("Opened by Alex.")
    expect(text).toContain("closes in 1h")
    expect(text).toContain("120 pts staked")
    const rows = Array.from(document.querySelectorAll('[aria-label="Outcomes"] li'))
    expect(rows).toHaveLength(2)
    expect(rows[0].textContent).toContain("Aff")
    expect(rows[0].textContent).toContain("60%")
  })

  it("shows the viewer's position on an outcome", () => {
    mount(
      <MarketCard
        market={market({ positions: [{ outcomeId: "o1", shares: 12.34, staked: 8 }] })}
        wallet={wallet}
        now={NOW}
        onChanged={onChanged}
      />,
    )
    expect(bodyText()).toContain("you: 12.3 sh / 8 pts")
  })

  it("quotes a bet and places it with the chosen outcome and stake", async () => {
    mount(<MarketCard market={market()} wallet={wallet} now={NOW} onChanged={onChanged} />)
    expect(bodyText()).toMatch(/Buys [\d.]+ shares at \d+% each; pays/)
    change(select("bet-outcome-m1"), "o2")
    change(stakeInput(), "75")
    submit(document.querySelector("form")!)
    await flush()
    expect(api.placeBet).toHaveBeenCalledWith("m1", { outcomeId: "o2", stake: 75 })
    expect(onChanged).toHaveBeenCalledTimes(1)
  })

  it("disables betting for a stake the wallet cannot cover, and drops the quote for a fractional one", () => {
    mount(<MarketCard market={market()} wallet={wallet} now={NOW} onChanged={onChanged} />)
    change(stakeInput(), "500")
    expect(button("Bet").disabled).toBe(true)
    change(stakeInput(), "1.5")
    expect(bodyText()).not.toContain("Buys")
    expect(button("Bet").disabled).toBe(true)
    change(stakeInput(), "20")
    expect(button("Bet").disabled).toBe(false)
  })

  it("shows a server error from a refused bet and does not refresh", async () => {
    api.placeBet.mockRejectedValue(new Error("Market closed."))
    mount(<MarketCard market={market()} wallet={wallet} now={NOW} onChanged={onChanged} />)
    submit(document.querySelector("form")!)
    await flush()
    expect(document.querySelector('[role="alert"]')?.textContent).toBe("Market closed.")
    expect(onChanged).not.toHaveBeenCalled()
  })

  it("falls back to a generic message for a non-Error rejection", async () => {
    api.placeBet.mockRejectedValue("nope")
    mount(<MarketCard market={market()} wallet={wallet} now={NOW} onChanged={onChanged} />)
    submit(document.querySelector("form")!)
    await flush()
    expect(document.querySelector('[role="alert"]')?.textContent).toBe("Could not place that bet.")
  })

  it("offers no bet form when signed out, closed, or settled", () => {
    mount(<MarketCard market={market()} wallet={null} now={NOW} onChanged={onChanged} />)
    expect(document.querySelector("form")).toBeNull()
    cleanup()
    mount(<MarketCard market={market()} wallet={wallet} now={NOW + 7200} onChanged={onChanged} />)
    expect(document.querySelector("form")).toBeNull()
    expect(bodyText()).toContain("betting closed")
  })

  it("describes a settled market: winner, note and the viewer's payout", () => {
    mount(
      <MarketCard
        market={market({
          status: "resolved",
          resolvedOutcome: "o2",
          resolutionNote: "Won 3-0 on ballots.",
          payout: 40,
        })}
        wallet={wallet}
        now={NOW}
        onChanged={onChanged}
      />,
    )
    const text = bodyText()
    expect(text).toContain("settled")
    expect(text).toContain("Won by Neg.")
    expect(text).toContain("Won 3-0 on ballots.")
    expect(text).toContain("You got back 40 pts.")
    expect(document.querySelector('[aria-label="Winner"]')).not.toBeNull()
    expect(document.querySelector("form")).toBeNull()
  })

  it("describes a voided market", () => {
    mount(<MarketCard market={market({ status: "void", payout: 25 })} wallet={wallet} now={NOW} onChanged={onChanged} />)
    expect(bodyText()).toContain("voided")
    expect(bodyText()).toContain("Voided — every stake was refunded.")
    expect(bodyText()).toContain("You got back 25 pts.")
    expect(document.querySelector('[aria-label="Winner"]')).toBeNull()
  })

  it("settles by hand once a winner is picked", async () => {
    mount(<MarketCard market={market({ canResolve: true })} wallet={wallet} now={NOW} onChanged={onChanged} />)
    expect(button("Settle").disabled).toBe(true)
    change(select("settle-m1"), "o1")
    expect(button("Settle").disabled).toBe(false)
    click(button("Settle"))
    await flush()
    expect(api.resolveMarket).toHaveBeenCalledWith("m1", { outcomeId: "o1" })
    expect(onChanged).toHaveBeenCalledTimes(1)
  })

  it("voids and refunds with a null outcome", async () => {
    mount(<MarketCard market={market({ canResolve: true })} wallet={wallet} now={NOW} onChanged={onChanged} />)
    click(button("Void and refund"))
    await flush()
    expect(api.resolveMarket).toHaveBeenCalledWith("m1", { outcomeId: null })
    expect(onChanged).toHaveBeenCalledTimes(1)
  })

  it("reports a failed settlement", async () => {
    api.resolveMarket.mockRejectedValue(new Error("Not allowed."))
    mount(<MarketCard market={market({ canResolve: true })} wallet={wallet} now={NOW} onChanged={onChanged} />)
    click(button("Void and refund"))
    await flush()
    expect(document.querySelector('[role="alert"]')?.textContent).toBe("Not allowed.")
    expect(onChanged).not.toHaveBeenCalled()
    api.resolveMarket.mockRejectedValue(42)
    click(button("Void and refund"))
    await flush()
    expect(document.querySelector('[role="alert"]')?.textContent).toBe("Could not settle that market.")
  })

  it("hides the settle controls from people who cannot resolve", () => {
    mount(<MarketCard market={market()} wallet={wallet} now={NOW} onChanged={onChanged} />)
    expect(document.getElementById("settle-m1")).toBeNull()
  })
})
