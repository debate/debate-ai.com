/**
 * @fileoverview The rating badge on every team label: `TeamLabel` draws the
 * badge its `rating` earns (silver Top, gold Legend, diamond Perfect 10, as
 * `ratingBadgeTier` decides) at the bottom of the pill, below the school and
 * last names, and nothing when the rating is missing or earns no tier.
 * `TeamCodeLabel` reads the rating off its rankings row, so the video, tournament
 * and school surfaces that draw labels from a row all get it.
 */

import { describe, expect, it } from "vite-plus/test"
import { renderToStaticMarkup } from "react-dom/server"
import { ratingBadgeTier } from "../src/rating-tier"
import { TeamCodeLabel, TeamLabel } from "../src/leaderboard/team-label/TeamLabel"

const label = (props: Record<string, unknown>) =>
  renderToStaticMarkup(<TeamLabel school="Nowhere High" debaters="Doe & Roe" {...props} />)
const code = (props: Record<string, unknown>) =>
  renderToStaticMarkup(<TeamCodeLabel label="Nowhere DR" hoverCard={false} {...props} />)

const row = (extra: Record<string, unknown> = {}) =>
  ({ school: "Nowhere High", name: "Doe & Roe", rank: 3, adjustedRating: 95, ...extra }) as never

describe("TeamLabel rating badge", () => {
  it.each([
    [85, "silver", "Top"],
    [95, "gold", "Legend"],
    [100, "diamond", "Perfect 10"],
  ])("draws the %s rating's %s tier as %s", (rating, tier, word) => {
    expect(ratingBadgeTier(rating)).toBe(tier)
    const html = label({ rating })
    expect(html).toContain(`data-rating-tier="${tier}"`)
    expect(html).toContain(`>${word}<`)
  })

  it("puts the badge at the bottom, after the last names, on its own row", () => {
    const html = label({ rating: 95, side: "aff" })
    expect(html.indexOf("Doe &amp; Roe")).toBeGreaterThan(-1)
    expect(html.indexOf("data-rating-tier")).toBeGreaterThan(html.indexOf("Doe &amp; Roe"))
    expect(html).toContain("flex-col")
    // The badge is the pill's last child.
    expect(html).toMatch(/<span data-rating-tier="gold"[^>]*>.*<\/span><\/span>$/)
  })

  it("moves a single-row label onto two rows so the badge sits below it", () => {
    const html = label({ school: null, debaters: "LL", rating: 85 })
    expect(html).toContain("flex-col")
    expect(html.indexOf("data-rating-tier")).toBeGreaterThan(html.indexOf(">LL<"))
  })

  it("draws nothing without a rating or when the rating earns no tier", () => {
    for (const rating of [undefined, null, Number.NaN, 0, 50]) {
      expect(ratingBadgeTier(rating)).toBeNull()
      expect(label({ rating })).not.toContain("data-rating-tier")
    }
    // A label that shows only its initials keeps its single row when no badge is drawn.
    expect(label({ school: null, debaters: "LL" })).not.toContain("flex-col")
  })

  it("renders no pill at all for an unnamed team, even with a rating", () => {
    expect(renderToStaticMarkup(<TeamLabel rating={100} />)).toBe("")
  })
})

describe("TeamCodeLabel rating badge", () => {
  it("reads the current rating off the team's rankings row", () => {
    expect(code({ ranking: row({ adjustedRating: 95 }) })).toContain('data-rating-tier="gold"')
    expect(code({ ranking: row({ adjustedRating: 85 }) })).toContain('data-rating-tier="silver"')
    expect(code({ ranking: row({ adjustedRating: 100 }) })).toContain('data-rating-tier="diamond"')
  })

  it("draws nothing for an unranked team or a row whose rating earns no tier", () => {
    expect(code({})).not.toContain("data-rating-tier")
    expect(code({ ranking: null })).not.toContain("data-rating-tier")
    expect(code({ ranking: row({ adjustedRating: 40 }) })).not.toContain("data-rating-tier")
    expect(code({ ranking: row({ adjustedRating: undefined }) })).not.toContain("data-rating-tier")
  })

  it("draws nothing for a past season's row, whose rating is on debatedata's scale", () => {
    expect(code({ ranking: row({ season: 2018, adjustedRating: undefined, rating: 95 }) })).not.toContain("data-rating-tier")
  })

  it("sits below the rank badge and last names, and can be turned off or given explicitly", () => {
    const html = code({ ranking: row(), showRank: true })
    expect(html.indexOf("data-team-rank")).toBeGreaterThan(-1)
    expect(html.indexOf("data-rating-tier")).toBeGreaterThan(html.indexOf("data-team-rank"))
    expect(code({ ranking: row(), ratingBadge: false })).not.toContain("data-rating-tier")
    expect(code({ rating: 100 })).toContain('data-rating-tier="diamond"')
  })

  it("keeps the badge inside a hover-card label", () => {
    const html = renderToStaticMarkup(<TeamCodeLabel label="Nowhere DR" ranking={row()} side="neg" bare />)
    expect(html).toContain('data-rating-tier="gold"')
    expect(html).toContain('data-side="neg"')
  })
})
