/**
 * @fileoverview A filled-in sample round so a new judge can see what a
 * finished flow looks like before judging their own.
 *
 * @module debate-flow2/lib/example-round
 */

import { type FlowCell, type FlowRow, type RoundState, newRound, newRowId } from "./round-state"
import { speakingOrder } from "./speeches"

type CellSpec = string | [text: string, marks: Partial<Omit<FlowCell, "text">>]

function row(cells: Record<string, CellSpec>): FlowRow {
  const out: Record<string, FlowCell> = {}
  for (const [id, spec] of Object.entries(cells)) {
    const [text, marks] = typeof spec === "string" ? [spec, {}] : spec
    out[id] = { text, dropped: false, extended: false, starred: false, ...marks }
  }
  return { id: newRowId(), cells: out }
}

/** A complete sample round on a data-center moratorium, judged up to the ballot. */
export function exampleRound(): RoundState {
  const base = newRound(
    "Resolved: The United States federal government should enact a moratorium on hyperscale data center construction.",
    "Example round",
  )
  return {
    ...base,
    proTeam: "Riverside AB",
    conTeam: "Lakeview CD",
    speechIndex: speakingOrder("pro").length - 1,
    view: "both",
    focus: false,
    sheets: {
      pro: [
        row({
          "pro-constructive": "C1 Power grid: data centers eat local electricity, bills up for families",
          "con-rebuttal": "Companies pay for own power plants; no proof bills rise",
          "pro-summary": ["Utility filings show rate hikes in 3 states; Con no answer to the study", { extended: true }],
          "con-summary": "Only a few states, not national",
          "pro-final": ["Families pay now, a bigger + sooner impact than Con's jobs", { extended: true, starred: true }],
          "con-final": "Grid upgrades help everyone later",
        }),
        row({
          "pro-constructive": "C2 Water: cooling drains rivers in dry areas",
          "con-rebuttal": "New designs recycle water",
          "pro-summary": "",
          "con-summary": "Pro dropped water",
        }),
      ],
      con: [
        row({
          "con-constructive": "C1 Jobs: construction + tech jobs in rural towns",
          "pro-rebuttal": "Few permanent jobs, mostly automated",
          "pro-summary": "Only ~50 jobs per site",
          "con-summary": ["Construction jobs still real for years", { extended: true }],
          "pro-final": "Small and short-lived",
          "con-final": ["Jobs = real people today", { extended: true }],
        }),
        row({
          "con-constructive": "C2 China: moratorium lets China win AI race",
          "pro-rebuttal": "",
          "con-summary": ["Pro never answered China", { extended: true, dropped: true }],
          "con-final": ["Dropped! Biggest impact in round", { starred: true }],
          "pro-final": "New argument: China slowed by chip limits",
        }),
      ],
    },
    notes: "Pro conceded in grand cross that the moratorium would be temporary.",
    vote: "con",
    rfd:
      "I voted Con because Pro never answered the China argument in Rebuttal or Summary, and Con told me it was the biggest impact. Pro's grid point was strong, but Pro's answer to China only came in Final Focus, which is too late.",
  }
}
