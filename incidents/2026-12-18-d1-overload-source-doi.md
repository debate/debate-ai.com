# 2026-12-18 — D1 overload on GET /source/doi

## Verdict

This is a Cloudflare D1 platform limit, not a defect in the source-browse query. No application code was changed.

D1 refused `select … from "debate_cards" where … LIKE …` with `D1 DB is overloaded. Too many resources consumed within a 10 second window`. `isD1Overloaded` in `packages/platform/debate-webview/src/lib/database/errors.ts` treats that wording as a compute-budget refusal: the database has used its share of work in a 10 second window, and the caller should send fewer statements, not a different query. The same sentence was the only `d1_all` error in the burst around this request, and the same afternoon also 500'd `/journal/[[...slug]]`, `/api/tabroom/[...path]`, and `/api/videos/meta`.

## What fired this run

Cron at 2026-12-18 17:04 UTC. Workers Observability Issues (`GET /accounts/{account_id}/workers/observability/issues`, status `active`, and the unfiltered summary) returned **0 active and 0 resolved issues**. There was no grouped issue id, fingerprint, or issue payload. The exception below is from the telemetry query API for the Worker that serves `https://debate-ai.com`.

Over the six hours before the query, `debate-ai-com` logged these HTTP 500 route spans (the matching `GET 500` / `POST 500` spans are the parent fetch spans of the same requests):

| Route span | Count |
| --- | --- |
| `GET /source/[slug]` | 13 |
| `GET /journal/[[...slug]]` | 2 |
| `GET /api/tabroom/[...path]` | 2 |
| `POST /api/tabroom/[...path]` | 1 |
| `GET /api/videos/meta` | 1 |

The newest user-facing 500 is `GET /source/doi` at 16:37:38 UTC. From 16:21:00 through 16:37:38 UTC, eleven outlet pages each 500'd once: `/source/blog`, `/source/commons`, `/source/digitalassets`, `/source/doi`, `/source/dukeupress`, `/source/globalresearch`, `/source/ncbi`, `/source/onlinelibrary`, `/source/psr`, `/source/truthout`, and `/source/usafa`. In that window every `d1_all` error span (73) carried the overload sentence and no other `error.type`.

`GET /api/videos/meta` at 13:19 UTC is the failure already written up in `incidents/2026-12-18-d1-overload-videos-meta.md`. Yesterday's `/source/fed` refusal is `incidents/2026-12-17-d1-overload-source-fed.md`. This note is the later `/source/doi` occurrence.

## Production exception

| Field | Value |
| --- | --- |
| Worker (`cloudflare.script_name` and `$metadata.service`) | `debate-ai-com` |
| Script version | `a8947ede-d080-48b9-9d90-af90119d1470` |
| Handler | `fetch` |
| Route | `GET /source/[slug]` |
| URL | `https://debate-ai.com/source/doi` |
| Outcome | HTTP 500 (`$metadata.error` `500` on the request span) |
| Ray | `a6bf97e578d3ec38` |
| Trace | `74156e125124897aa9050b19212e1b6c` |
| When | 2026-12-18 16:37:38 UTC |
| Fetch span | wall 131 ms, CPU 84 ms |
| Route span | 39 ms |

The fetch span does not carry a separate Workers request id. The ray above is the request identifier on that span.

Drizzle's wrapper (the driver's own complaint is `error.type` on the `d1_all` spans, not this message):

```
Failed query: select "id", "tag", "cite", "fullcite", "summary", "spoken", "fulltext", "text_length", "markup", "pocket", "hat", "block", "bucket_id", "duplicate_count", "side", "caselist_display_name", "year", "event", "level", "source_file", "source_url", "imported_at" from "debate_cards" where ("debate_cards"."source_url" LIKE ? ESCAPE '\' or "debate_cards"."cite" LIKE ? ESCAPE '\' or "debate_cards"."fullcite" LIKE ? ESCAPE '\') order by "debate_cards"."duplicate_count" desc, "debate_cards"."id" desc limit ?
params: %doi%,%doi%,%doi%,40
```

Both `d1_all` spans for that statement:

```
D1 DB is overloaded. Too many resources consumed within a 10 second window.
```

They lasted 38 ms (`generateMetadata`) and 39 ms (render). The database answered the refusal immediately. The statement did not run long enough to be a query that exhausted its own time.

Exception stacks (bundled). `generateMetadata` span `1cc92c4044d8f7a3`:

```
Error: Failed query: … debate_cards … LIKE … limit ?
params: %doi%,%doi%,%doi%,40
    at fs.queryWithCache (_next/static/context-ni0sbLpP.js:14:18984)
    at async fs.values (_next/static/context-ni0sbLpP.js:14:24290)
    at async fs.all (_next/static/context-ni0sbLpP.js:14:23457)
    at async p (_next/static/source-browse-CuNpufl-.js:1:1501)
    at async d (_next/static/page-TIVWUzi-.js:1:613)
    at async oe (_next/static/metadata-route-segments-DbUSKa05.js:1:6204)
    at async oW (index.js:28:197)
```

Render span `92d9cb15c2ceee6b`:

```
Error: Failed query: … debate_cards … LIKE … limit ?
params: %doi%,%doi%,%doi%,40
    at fs.queryWithCache (_next/static/context-ni0sbLpP.js:14:18984)
    at async fs.values (_next/static/context-ni0sbLpP.js:14:24290)
    at async fs.all (_next/static/context-ni0sbLpP.js:14:23457)
    at async p (_next/static/source-browse-CuNpufl-.js:1:1501)
    at async f (_next/static/page-TIVWUzi-.js:1:1071)
```

## Source map (bundled frame → repository)

The chunk names match the modules, and the span names name the two callers. There is no source map in this trace; the frames below are those chunks plus the current source of the same functions. The chunks are the same files named in `incidents/2026-12-17-d1-overload-source-fed.md`.

| Bundled frame or span | Source |
| --- | --- |
| `GET /source/[slug]` and `render route (app) /source/[slug]` | `apps/debate-web/app/source/[slug]/page.tsx` |
| `d` in `page-*.js`, under `generateMetadata /source/[slug]/page` | `generateMetadata` (line 24), which calls `loadSourceBrowsePage` |
| `f` in `page-*.js`, under the render span | default export `SourceBrowsePage` (line 41), which calls `loadSourceBrowsePage` again |
| `p` in `source-browse-*.js` | `loadSourceBrowsePage` in `apps/debate-web/lib/search/source-browse.ts` (lines 136–141): `db.select().from(debateCards).where(where).orderBy(desc(duplicateCount), desc(id)).limit(fetchLimit)` |
| `fs.queryWithCache` / `fs.all` | Drizzle executing that select on D1 |

`/source/doi` is an outlet slug, not a type rollup. `fetchLimit` is `SOURCE_BROWSE_CARD_LIMIT` (40), which matches the bound limit. The three identical `%doi%` parameters are `sourceOutletCondition` in `apps/debate-web/lib/search/debate-card-search.ts`: one match term applied to `source_url`, `cite`, and `fullcite`. `outletMatchTerms` uses the slug itself when the outlet is not in the known list. That is the existing card-search predicate, not a new or mistyped SQL string. `db.select()` names every `debate_cards` column, including `spoken`, `fulltext`, and `markup`.

The page runs that select twice, once from `generateMetadata` and once from the page. On this trace both copies were refused. The first refusal already happened, so skipping the second select would not have made this response succeed.

## Why this stays an analysis

`isD1Overloaded` tells callers to stop sending more statements. Both copies of a legal `SELECT` were refused in under 40 ms, and 73 other `d1_all` spans in the same window failed with the same sentence, including routes that do not run this `debate_cards` filter. Narrowing the column list or dropping the metadata select might reduce one request's cost on a database that is accepting work. It would not have made a database that is already over its 10 second budget accept this statement, and it would not explain the journal, Tabroom, and video-metadata 500s.

No `wrangler.jsonc`, binding, package manifest, or dependency was edited.

## Assumption about production configuration

Observability's script name for `https://debate-ai.com` is `debate-ai-com`, which matches `apps/debate-web/wrangler.jsonc` `name`. `loadSourceBrowsePage` reads through `getCorpusDBFromContext`. Until `D1_USE_CORPUS` is set, that binding resolves to the app database `debate-ai-db` (`apps/debate-web/lib/database/d1-roles.ts`). This note does not know whether that flag is on in production, and the `d1_all` span does not name the binding. If the flag is off, this 500 is the app database. If it is on, the refusal is `debate-ai-db-corpus`. Either database returns the same overload sentence.
