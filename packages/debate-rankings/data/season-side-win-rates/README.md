# Past-season Aff / Neg / Elim win rates

Filled by `bun run sync-side-win-rates` in this package. Each
`<format>/<seasonYear>.json` holds ballot-backed Aff Win / Neg Win / Aff Elim /
Neg Elim percentages for the season's top 100 Extinction.GG teams.
`loadRankingDataset` merges them into prior-season leaderboard rows; missing
teams stay `null` ("—"). Rates are never invented.

## Refresh

```bash
# College Policy 2025-26 from the rankings submodule's archived Tabroom CSVs
# (no Tabroom login required):
bun run sync-side-win-rates -- --format college --season 2026 --upstream-only

# Other prior seasons need a signed-in TabroomToken (most past pairings are
# login-walled without it):
TABROOM_API_KEY='…' bun run sync-side-win-rates -- --format college --season 2025
TABROOM_API_KEY='…' bun run sync-side-win-rates -- --format college
```

Formats: `college`, `pf`, `ld`, `policy`. Default is prior seasons for `college`.

Raw Tabroom responses cache under `packages/debate-rankings/.cache/side-win-rates/`
(git-ignored). Ambiguous unmatched entry counts land in
`.cache/side-win-rates/unmatched-<format>-<season>.json` for optional review.

## Coverage (bundled sample)

| Format | Season | Teams with rates | Source |
| --- | --- | --- | --- |
| college | 2026 (2025-26) | 93 / 100 | submodule Tabroom exports (20 tournaments, 4128 pairings) |

Still needs a production run with `TABROOM_API_KEY` for:

- College Policy seasons before 2025-26 (no submodule ballot archive)
- Closing the 7 top-100 gaps in 2025-26 that had no decided rounds in the 20 archived tournaments (live Tabroom API for the rest of the NDT/CEDA calendar)
- PF / LD / HS Policy prior seasons, if those Aff/Neg columns should fill the same way
