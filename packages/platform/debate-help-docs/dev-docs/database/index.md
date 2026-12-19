---
title: Database
description: The tables in the app's D1 databases, column by column
---

# Database

The app runs on **two** Cloudflare D1 databases that share one schema:

| Database | Binding | What lives there after cutover |
| --- | --- | --- |
| `debate-ai-db` | `debate_db` | Auth, accounts, settings, saved tools, forums, billing, … |
| `debate-ai-db-corpus` | `debate_db_corpus` | Shared content: videos, debate cards (+ FTS), caselist, sync/import history |

Locally the same schema runs on SQLite through libSQL / Miniflare. Until Worker var
`D1_USE_CORPUS` is set, corpus helpers still resolve to `debate_db` — see
[Deploy → Second D1 / corpus cutover](../setup/deploy.md#second-d1--corpus-cutover) and
`apps/debate-web/lib/database/d1-roles.ts`.

Tables are documented on three pages:

| Page | What it covers |
| --- | --- |
| [App tables](./app-schema.md) | Every table in `apps/debate-web/lib/database/schema.ts`, with columns, types, keys and what each column is for, plus the FTS search index and migration bookkeeping tables |
| [Tabroom Drizzle schema](./tabroom-drizzle-schema.md) | The Tabroom kysely-codegen tables converted to Drizzle SQLite in `apps/debate-web/lib/database/tabroom-schema.ts`. Catalog only — no Tabroom database connection |
| [Tabroom tables](./tabroom-schema.md) | The Tabroom tournament tables from `packages/tournaments/debate-tournaments/migrations` (generated / gitignored). Produced by `scripts/sync-upstream.mjs`; edit descriptions in place, they are carried over |

How the tables reach a database is in [Deploy](../setup/deploy.md#create-the-schema).

## Keeping it current

These pages are not regenerated from `schema.ts`. When you add or change a table in `schema.ts`
or a package migration, update its entry here in the same change. If the table is shared content
(videos/cards/caselist growth), add it to `CORPUS_TABLES` in `lib/database/d1-roles.ts` as well.
When the vendored Tabroom kysely types change, regenerate the Drizzle catalog with
`bun .github/scripts/write-tabroom-drizzle.ts`.
