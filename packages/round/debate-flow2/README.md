# debate-flow2

**flow2** is a one-page Public Forum flow made for lay (first-time) judges. It
lives at [`/flow2`](https://debate-ai.com/flow2).

1. **Set up the round**: resolution (prefilled with the current NSDA PF topic
   from `@debate-ai/rankings/data/debate-topics.json`), team names, a coach
   card for every speech ("listen for / write / careful"), the speech timer,
   3-minute prep timers for each team, and the speaking order.
2. **Your flow**: one sheet per team. Each row is one argument; columns are
   that team's constructive, the other team's rebuttal, both summaries and
   both final focuses. Boxes can be marked 💤 dropped, ➜ extended, ⭐ deciding.
   Focus mode follows the current speech and dims the other columns.
3. **Your decision**: three guiding questions, hints for unanswered and
   un-extended arguments, the vote, the reason for decision, copy / print,
   and optional AI feedback.

The round being written is saved only in the browser (`localStorage` key
`debate-ai:flow2:round-v1`), and the page says so. **Save round** copies it to a
second store (`flow2SavedRounds`), which syncs to a signed-in judge's account; later
edits to a saved round save by themselves, and **Undo changes** puts an opened
round back to how it was. AI feedback runs on the judge's own OpenRouter
account (OAuth PKCE sign-in or a pasted key) and always uses `openrouter/free`.

```tsx
import { Flow2App } from "@debate-ai/flow2"
import "@debate-ai/flow2/styles/flow2.css"
```

flow2 is separate from `@debate-ai/flow-ebb` (`packages/round/debate-flow`), the
keyboard-first flow editor used inside live rounds.

It was written from scratch for this repo, with features modeled on the
public "Flower" PF judge flow at flower.devfire.io; no code or assets from
that site are included (it publishes no license or source).
