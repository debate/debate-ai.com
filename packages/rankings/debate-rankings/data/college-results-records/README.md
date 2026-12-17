# College Debate Results — top-500 team records

Filled by `bun run sync-college-results-seasons` in this package. Each
`<seasonEndYear>.json` holds every ballot-backed round the season's top 500
college policy teams debated (any opponent) on
[College Debate Results](https://collegedebateresults.vercel.app), plus Aff /
Neg / Aff Elim / Neg Elim win counts and rates.

The same Aff/Neg/Elim rates are also written to
`../season-side-win-rates/college/<season>.json` so `loadRankingDataset` can
merge them for past seasons (same shape as the Tabroom side-win-rates sync).

## Refresh

```bash
# Last 15 prior seasons, top 500 (default). Public API — no TABROOM_API_KEY.
bun run sync-college-results-seasons

# One season / dry run:
bun run sync-college-results-seasons -- --season 2026 --max-tournaments 2
```

Ranking: Extinction.GG Elo when the season is covered (2015-16 on); older
seasons rank by decided-round wins from the scraped data. Raw API responses
cache under `packages/rankings/debate-rankings/.cache/college-results-seasons/`.

## Aff / Neg metrics

| Field | Meaning |
| --- | --- |
| Aff wins / Aff rounds | Decided debates the team was Aff; win when the site decision is AFF |
| Neg wins / Neg rounds | Same on Neg |
| Aff Elim / Neg Elim | Same counters restricted to elimination rounds (Finals … Triples / `round_type=elim`) |
| Rates | `100 * wins / rounds`, two decimals; `null` when that side had no rounds |

Only explicit AFF/NEG decisions count (byes and blanks are skipped). Inferred
elim advancement is never used — College Debate Results already publishes
ballot decisions.
