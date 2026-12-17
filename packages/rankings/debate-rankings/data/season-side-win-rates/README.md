# Past-season Aff / Neg / Elim win rates

Filled by `bun run sync-side-win-rates` in this package (Tabroom ballots), by
`bun run sync-college-results-seasons` for college policy (College Debate
Results API — top 500, last 15 prior seasons, no Tabroom login), or by the
admin Imports card **Sync Aff / Neg / Elim win rates** (`/admin#cards/imports`
→ `/api/admin/side-win-rates-sync`), which reuses the Tabroom client,
Extinction.GG / NPDL rankings, and `computeSeasonSideWinRates` aggregation and
stores progress + result JSON in D1. Each bundled
`<format>/<seasonYear>.json` holds ballot-backed Aff Win / Neg Win / Aff Elim /
Neg Elim percentages for the season's top teams (100 for the Tabroom job;
500 for the college-results sync).
`loadRankingDataset` merges the bundled files into prior-season leaderboard
rows; missing teams stay `null` ("—"). Rates are never invented. Admin D1
results are for operator preview until exported/committed here.

## Refresh

```bash
# College Policy 2025-26 from the rankings submodule's archived Tabroom CSVs
# (no Tabroom login required):
bun run sync-side-win-rates -- --format college --season 2026 --upstream-only

# Other prior seasons need a signed-in TabroomToken (most past pairings are
# login-walled without it):
TABROOM_API_KEY='…' bun run sync-side-win-rates -- --format college --season 2025
TABROOM_API_KEY='…' bun run sync-side-win-rates -- --format college

# All five formats (PF, LD, HS Policy, College Policy, Parli), last 10 prior seasons:
TABROOM_API_KEY='…' bun run sync-side-win-rates -- \
  --format pf --format ld --format policy --format college --format parli
```

Formats: `college`, `pf`, `ld`, `policy`, `parli`. Default CLI format is still
`college` (prior seasons). The admin panel defaults to all five formats, last
10 prior seasons, top 100, Tabroom + Extinction.GG sources on. Parli rankings
come from NPDL (D1 or bundled `npdl-rankings.json`), not Extinction.GG.

Without a Tabroom session the admin UI fails clearly: save a login under
**Admin → Service logins**, or set the Worker secret `TABROOM_API_KEY`
(TabroomToken cookie). Related: championship side-bias sync (DEB-155) and prod
Tabroom session gaps (DEB-361).

Raw Tabroom responses cache under `packages/rankings/debate-rankings/.cache/side-win-rates/`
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
