# 2026-12-19 — D1 overload on GET /source/migrationpolicy

## Verdict

This is a Cloudflare D1 platform limit, not a defect in the source-browse query. No application code was changed.

D1 refused `select … from "debate_cards" where … LIKE …` with `D1 DB is overloaded. Too many resources consumed within a 10 second window`. `isD1Overloaded` in `packages/platform/debate-webview/src/lib/database/errors.ts` treats that wording as a compute-budget refusal: the database has used its share of work in a 10 second window, and the caller should send fewer statements, not a different query. The same sentence was the only D1 error type on the `d1_all` and `d1_run` spans in the hour around this request, including `select count(*) from "videos"` and `insert into "user_presence"`.

## What fired this run

Cron at 2026-12-19 17:04 UTC. Workers Observability Issues (`GET /accounts/{account_id}/workers/observability/issues`, status `active`, and the unfiltered summary) returned **0 active and 0 resolved issues**. There was no grouped issue id, fingerprint, or issue payload. The exception below is from the telemetry query API for the Worker that serves `https://debate-ai.com`.

Over the six hours before the query, `debate-ai-com` returned these HTTP 5xx route counts:

| Route | Status | Count |
| --- | --- | --- |
| `GET /api/rankings/school-seasons` | 502 | 4 |
| `GET /api/rankings/class-years` | 503 | 2 |
| `GET /api/caselist-documents` | 500 | 1 |
| `GET /source/fhi` | 500 | 1 |
| `GET /source/migrationpolicy` | 500 | 1 |
| `GET /api/follows` | 503 | 1 |
| `GET /api/schools/cis` | 503 | 1 |

The newest user-facing 500 is `GET /source/migrationpolicy` at 16:10:27 UTC. Fifty-two minutes earlier, `GET /source/fhi` 500'd on the same `debate_cards` select. From 15:32 UTC through 16:10 UTC every D1 error span in that window (12) carried the overload sentence and no other `error.type`.

Yesterday's `/source/doi` refusal is recorded in the closed pull request that added `incidents/2026-12-18-d1-overload-source-doi.md`. Those notes are no longer on `master`. This note is the later `/source/migrationpolicy` occurrence.

## Production exception

| Field | Value |
| --- | --- |
| Worker (`cloudflare.script_name` and `$metadata.service`) | `debate-ai-com` |
| Script version | `299cd4f3-f663-4005-a771-328e6bfc6469` |
| Handler | `fetch` |
| Route | `GET /source/[slug]` |
| URL | `https://debate-ai.com/source/migrationpolicy` |
| Outcome | HTTP 500 (`$metadata.error` `500` on the request span) |
| Ray | `a6c7ac6609705467` |
| Request id | `dfeecd9de53ee613ee5327292615af96` |
| Trace | `7ea40075b07f7e012e7db9433fc566b0` |
| When | 2026-12-19 16:10:27 UTC |
| Fetch span | wall 41153 ms, CPU 164 ms, time to first byte 42959 ms |
| Route span | 41122 ms |

Drizzle's wrapper (the driver's own complaint is `error.type` on the `d1_all` spans, not this message):

```
Failed query: select "id", "tag", "cite", "fullcite", "summary", "spoken", "fulltext", "text_length", "markup", "pocket", "hat", "block", "bucket_id", "duplicate_count", "side", "caselist_display_name", "year", "event", "level", "source_file", "source_url", "imported_at" from "debate_cards" where ("debate_cards"."source_url" LIKE ? ESCAPE '\' or "debate_cards"."cite" LIKE ? ESCAPE '\' or "debate_cards"."fullcite" LIKE ? ESCAPE '\') order by "debate_cards"."duplicate_count" desc, "debate_cards"."id" desc limit ?
params: %migrationpolicy%,%migrationpolicy%,%migrationpolicy%,40
```

Both `d1_all` spans for that statement:

```
D1 DB is overloaded. Too many resources consumed within a 10 second window.
```

They lasted 41122 ms (`generateMetadata`, span `d0c8ec40bd6452b5`) and 41122 ms (render, span `957f9685edb75228`). The Worker spent 164 ms of CPU. D1 held the statements for about 41 seconds and then refused them. That matches the queued-overload case already described in `packages/platform/debate-webview/src/lib/database/d1-retry.ts`: a statement can sit for 30+ seconds before D1 fails it. The earlier `/source/fhi` copy of the same select was refused in 360 ms (trace `39d934ecdd01abb49bb647127e0263b3`, ray `a6c7607de8a45705`, script `cda6ae06-3d74-4b67-a69d-8717119b95a9`, wall 587 ms). Other overload refusals in the same hour returned in 39–42 ms. The statement did not run as a successful scan that exhausted its own time; D1 answered with the budget sentence after waiting.

Exception stacks (bundled). `generateMetadata` span `97eb21f9448c2800`:

```
Error: Failed query: … debate_cards … LIKE … limit ?
params: %migrationpolicy%,%migrationpolicy%,%migrationpolicy%,40
    at fs.queryWithCache (_next/static/context-DfBC1Bx6.js:14:18984)
    at async fs.values (_next/static/context-DfBC1Bx6.js:14:24290)
    at async fs.all (_next/static/context-DfBC1Bx6.js:14:23457)
    at async p (_next/static/source-browse-BsrSdQHV.js:1:1501)
    at async d (_next/static/page-DqGjeHUk.js:1:613)
    at async oe (_next/static/metadata-route-segments-CwtGJQPe.js:1:6204)
    at async eq (index.js:31:197)
```

Render span `ea318115e489bb5d`:

```
Error: Failed query: … debate_cards … LIKE … limit ?
params: %migrationpolicy%,%migrationpolicy%,%migrationpolicy%,40
    at fs.queryWithCache (_next/static/context-DfBC1Bx6.js:14:18984)
    at async fs.values (_next/static/context-DfBC1Bx6.js:14:24290)
    at async fs.all (_next/static/context-DfBC1Bx6.js:14:23457)
    at async p (_next/static/source-browse-BsrSdQHV.js:1:1501)
    at async f (_next/static/page-DqGjeHUk.js:1:1071)
```

React error #441 is the production Server Components wrapper around that thrown query error. The vinext log line is the same render failure.

## Source map (bundled frame → repository)

The chunk names match the modules, and the span names name the two callers. There is no source map in this trace; the frames below are those chunks plus the current source of the same functions.

| Bundled frame or span | Source |
| --- | --- |
| `GET /source/[slug]` and `render route (app) /source/[slug]` | `apps/debate-web/app/source/[slug]/page.tsx` |
| `d` in `page-*.js`, under `generateMetadata /source/[slug]/page` | `generateMetadata` (line 24), which calls `loadSourceBrowsePage` |
| `f` in `page-*.js`, under the render span | default export `SourceBrowsePage` (line 41), which calls `loadSourceBrowsePage` again |
| `p` in `source-browse-*.js` | `loadSourceBrowsePage` in `apps/debate-web/lib/search/source-browse.ts` (lines 136–141): `db.select().from(debateCards).where(where).orderBy(desc(duplicateCount), desc(id)).limit(fetchLimit)` |
| `fs.queryWithCache` / `fs.all` | Drizzle executing that select on D1 |

`/source/migrationpolicy` is an outlet slug, not a type rollup. `fetchLimit` is `SOURCE_BROWSE_CARD_LIMIT` (40), which matches the bound limit. The three identical `%migrationpolicy%` parameters are `sourceOutletCondition` in `apps/debate-web/lib/search/debate-card-search.ts`: one match term applied to `source_url`, `cite`, and `fullcite`. `outletMatchTerms` uses the slug itself when the outlet is not in the known list. That is the existing card-search predicate, not a new or mistyped SQL string. `db.select()` names every `debate_cards` column, including `spoken`, `fulltext`, and `markup`.

The page runs that select twice, once from `generateMetadata` and once from the page. On this trace both copies were refused. The first refusal already happened, so skipping the second select would not have made this response succeed.

## Why this stays an analysis

`isD1Overloaded` tells callers to stop sending more statements. Both copies of a legal `SELECT` were refused, and other D1 spans in the same hour failed with the same sentence on routes that do not run this `debate_cards` filter (`videos` counts, `user_presence` upserts, rankings, follows, school members). Narrowing the column list or dropping the metadata select might reduce one request's cost on a database that is accepting work. It would not have made a database that is already over its 10 second budget accept this statement, and it would not explain the other 5xx routes.

`loadSourceBrowsePage` does not wrap the select in `withD1Retry`. Adding that wrapper would retry an overload, which `errors.ts` says not to do, and the default retry deadline is 8 seconds while this refusal arrived after 41 seconds. A timeout wrapper could turn a long wait into a faster 503. That would change how the page reports the same platform refusal. It would not make D1 accept the statement.

No `wrangler.jsonc`, binding, package manifest, or dependency was edited.

## Assumption about production configuration

Observability's script name for `https://debate-ai.com` is `debate-ai-com`, which matches `apps/debate-web/wrangler.jsonc` `name`. `loadSourceBrowsePage` reads through `getCorpusDBFromContext`. Until `D1_USE_CORPUS` is set, that binding resolves to the app database `debate-ai-db` (`apps/debate-web/lib/database/d1-roles.ts`). This note does not know whether that flag is on in production, and the `d1_all` span names the binding type `D1` without the database name. If the flag is off, this 500 is the app database. If it is on, the refusal is `debate-ai-db-corpus`. Either database returns the same overload sentence.
