# Synergy Slayer journal MDX (SQL source)

Full Synergy Slayer paper MDX lives here — **not** under `content/docs/journal/`,
and **not** in the web app Vite/RSC graph. Production serves bodies from the
`synergy_slayer_mdx` D1 table; `content/docs/journal/{paper}/*.mdx` are
frontmatter-only stubs so Fumadocs keeps the page tree and URLs.

| Path | Role |
| --- | --- |
| `{paper}/*.mdx` | Source of truth for regenerating the seed / admin edits |
| `seed.json` | Snapshot loaded via ASSETS (`/_data/synergy-slayer-mdx-seed.json`) for any slug D1 does not already have |

Papers: `critiques`, `critical-theory`, `intrinsicness`, `activism`,
`collective-consciousness`.

The critiques and critical-theory papers are also kept in sync from their
Google Docs by **Admin → Paper concert** (`lib/paper-concert/`). The concert
stores those Doc URLs, detects text updates, scrapes with QwkSearch, and
publishes MDX sections plus a RefDoc `references` page into `synergy_slayer_mdx`.
