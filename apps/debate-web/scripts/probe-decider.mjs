#!/usr/bin/env node
/**
 * Makes one real Decider call and prints the raw JSON, to see the response
 * shape before trusting `lib/ai/decider.ts`'s types:
 *
 *   OPENROUTER_API_KEY=sk-or-... node apps/debate-web/scripts/probe-decider.mjs [model]
 *
 * The key comes from the environment only and is never printed.
 */
const key = process.env.OPENROUTER_API_KEY?.trim()
if (!key) {
  console.error("Set OPENROUTER_API_KEY to run a live call.")
  process.exit(1)
}
const model = process.argv[2] ?? "perplexity/pplx-decider-v1.3:free"

const res = await fetch("https://openrouter.ai/api/alpha/decisions", {
  method: "POST",
  headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
  body: JSON.stringify({
    model,
    state: {
      round: "Policy debate, 2NR. The negative goes for the disadvantage; the 2AC dropped the link turn.",
      judge: "A technical flow judge who treats dropped arguments as true.",
    },
    questions: {
      aff_wins: {
        type: "noul",
        instructions: "Does the affirmative win this round?",
        criteria: { true: "The affirmative wins.", false: "The negative wins." },
      },
      best_strategy: {
        type: "choice",
        instructions: "Which 2NR strategy is most likely to win for the negative?",
        criteria: { alt_1: "Collapse to the disadvantage.", alt_2: "Go for theory.", alt_3: "Spread across every off-case position." },
      },
      margin: {
        type: "score",
        instructions: "How strongly does the flow favor the negative?",
        criteria: ["Clearly aff", "Slightly aff", "Slightly neg", "Clearly neg"],
      },
    },
  }),
})
console.log(`HTTP ${res.status}  model=${model}`)
console.log(JSON.stringify(await res.json().catch(() => null), null, 2))
