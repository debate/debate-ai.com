# College Parli head-to-head seed

`bun run sync-college-parli` fetches the NPTE matchup snapshot from
[debate-ranking-college-parli `data/h2h.json`](https://raw.githubusercontent.com/debate/debate-ranking-college-parli/refs/heads/main/data/h2h.json)
into a local gitignored `../college-parli-h2h.json` and writes derived season
team and school tables to `../college-parli-rankings.json`. Seed loads the
matchups into D1 `college_parli_h2h`. The source publishes no points, Elo, or ranks.

Seasons are the labels in the file (`2021-2022` through the newest season
present). Counted debates are rows whose status is `CONFIRMED` or `INFERRED`
and whose winner is `a` or `b`. Four UNKNOWN rows have no opponent school
and stay out of the records. Mile High pt 1 2023 is absent because the
source build skipped it (no matchups). Refresh with `bun run sync-college-parli`,
then re-seed D1 from `apps/debate-web`.
