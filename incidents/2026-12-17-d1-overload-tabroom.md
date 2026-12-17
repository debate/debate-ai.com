# 2026-12-17 — D1 overload on GET /api/tabroom/pages/invite/upcoming

## Verdict

This is a Cloudflare D1 platform limit, not a defect in the upcoming-tournaments handler. No application code was changed.

D1 rejected statements on this request with `D1_ERROR: D1 DB is overloaded. Too many resources consumed within a 10 second window`. That wording is D1's compute budget for a database over a 10 second window (`isD1Overloaded` in `packages/platform/debate-webview/src/lib/database/errors.ts`). The same refusal showed up on unrelated routes in the same window (room websockets, `/practice/versus-ai`, `/api/collab-relay/account`, `/api/doc/documents/file-index`, `/api/learn-decks`). A query change in `getFutureTourns` would not explain those other routes failing together.

## What fired this run

The automation event was GitHub Actions run [50038137131](https://github.com/debate/debate-ai.com/actions/runs/50038137131) (Tests, `test-packages.yml`) on `a1ebd1a5a34a89787d798b0fac59671dd6a76550`, conclusion `failure`. That job failed in Vitest, not in the Worker:

- File: `apps/debate-web/lib/__tests__/docs-voice-reader.test.tsx`
- Test: `the Voice menu and reading > shows a ball on the active word, pauses and resumes from the menu`
- Assertion: expected spoken text `"First one here. Second one there."`, received `"Another paragraph."`

That is a jsdom unit-test failure. It is not the production exception below, and it is out of scope for this note.

Workers Observability Issues (`GET /accounts/{account_id}/workers/observability/issues`) had **0 active and 0 resolved issues**, so there was no grouped issue payload or issue id to parse. The exception below was taken from the telemetry query API for the Worker that serves `https://debate-ai.com`.

## Production exception

| Field | Value |
| --- | --- |
| Worker (`$workers.scriptName` and `$metadata.service`) | `debate-ai-com` |
| Script version | `52578bde-777a-4487-a2ce-24ee918be571` |
| Route | `GET /api/tabroom/pages/invite/upcoming` |
| URL | `https://debate-ai.com/api/tabroom/pages/invite/upcoming` |
| Outcome | HTTP 500 (`$metadata.error` `500` on the request span) |
| requestId | `871adf5b758d5aca440e5596fbc4814f` |
| When | 2026-12-17, about 11:23 UTC (event timestamps `1797506601514`–`1797506602145`) |

Exception logged as `[tabroom] unhandled route error`. The captured line is the stack only; the D1 sentence is on the other logs for this same requestId (see below).

```
at D1DatabaseSession._sendOrThrow (cloudflare-internal:d1-api:191:19)
at async cloudflare-internal:d1-api:470:19
at async index.js:21:23326
at async _next/static/context-ni0sbLpP.js:14:106533
at async i (_next/static/context-ni0sbLpP.js:14:106243)
at async Ts.executeQuery (_next/static/route-PLmG9Aqv.js:8:23179)
at async _next/static/session-DtIqJLWO.js:40:73639
at async Ti.provideConnection (_next/static/route-PLmG9Aqv.js:1:29716)
at async e.executeQuery (_next/static/session-DtIqJLWO.js:40:73601)
at async _next/static/route-PLmG9Aqv.js:589:632
```

Same requestId, explicit D1 text (schema safety net, not the tournaments SELECT):

```
Could not ensure organization tables: Failed query: SELECT name FROM sqlite_master ...
Could not ensure passkey / two-factor tables: Failed query: SELECT name FROM sqlite_master ...
Could not ensure admin plugin user columns: Failed query: PRAGMA table_info("user") ...
Could not ensure admin plugin session columns: Failed query: PRAGMA table_info("session") ...
```

Each of those ends with `D1_ERROR: D1 DB is overloaded. Too many resources consumed within a 10 second window`.

Over the 3 hours ending when this was queried: **19** log lines containing `D1 DB is overloaded` on `debate-ai-com`, and **2** `[tabroom] unhandled route error` lines. Over 6 hours the same service had about **162** HTTP 503s and **15** HTTP 500s among its traced requests. The overload is account-wide load, not one handler throwing a bad SQL string.

## Source map (bundled frame → repository)

| Bundled frame or log prefix | Source |
| --- | --- |
| `[tabroom] unhandled route error` | `packages/tournaments/debate-tournaments/src/api/express-adapter.ts` (`done`, around the `console.error` that always finishes the response as HTTP 500) |
| `GET /api/tabroom/pages/invite/upcoming` | `apps/debate-web/app/api/tabroom/[...path]/route.ts` → `apps/debate-web/lib/tournaments/handler.ts` (`handleTabroomRequest`) → `getFutureTourns` in `packages/tournaments/debate-tabroom/src/indexcards/api/controllers/pages/invite/inviteController.js` |
| `_next/static/route-PLmG9Aqv.js` `executeQuery` / `provideConnection` | Drizzle executing that route's D1 statement inside the tabroom route chunk. The chunk is minified; the application frame that reports the failure is the adapter above. |
| `Could not ensure …` | `ensureAuthSchema` in `apps/debate-web/lib/auth/index.ts` |
| `schema-guard-*.js` | `apps/debate-web/lib/database/schema-guard.ts` (`createMissingSchemaObjects`, one `sqlite_master` read) |
| `ensure-columns-*.js` | `apps/debate-web/lib/database/ensure-columns.ts` (`PRAGMA table_info`) |
| `D1 session: discarding the client's bookmark and retrying without it` | `dropClientBookmark` in `apps/debate-web/lib/database/d1-session.ts` |

On this request the bookmark-drop warning's stack is the schema check (`schema-guard` → `ensure-columns`), not `getFutureTourns`. The schema check already uses `withD1Retry`, which retries an overload a few times with jitter. `dropClientBookmark` also replays a failed read on a resumed session when the request is GET/HEAD, including when the error is overload. `isD1Overloaded` says a caller should stop sending more statements and answer busy. Both retries were already running when D1 was refusing work. They did not create the refusal: the first schema read on this request was already rejected for the 10 second budget.

`getFutureTourns` is a wide SELECT with correlated counts. It is a plausible contributor to D1 compute, but this request failed only after D1 was already refusing `sqlite_master` and `PRAGMA table_info` for auth, and other routes failed the same way. There is no single statement here that is clearly illegal or mistyped.

## Why this stays an analysis

`express-adapter.ts` maps every thrown error to HTTP 500. A D1 overload would be a better fit for 503, which is what `withRouteErrors` does for `D1TimeoutError` elsewhere. Changing that status would not make the upcoming list succeed, and it would not be the cause of the refusal. `dropClientBookmark` retrying overload on GET is broader than the comment in `errors.ts`, but the first failure on this requestId was already an overload, so removing the retry is not a demonstrated fix for this 500.

No `wrangler.jsonc`, binding, or dependency was edited.

## Assumption about production configuration

Observability's script name for `https://debate-ai.com` is `debate-ai-com`. `apps/debate-web/wrangler.jsonc` names the Worker `d-ebate-app`. `apps/debate-web/deploy.json` sets `productionWorkerName` to `debate-ai-com`, and `apps/debate-web/lib/emails/campaign.ts` documents the split: debate-ai.com is served by `debate-ai-com`, while d.ebate.app and ebate.app are served by `d-ebate-app`. This note assumes that split is what is deployed, and that the D1 binding on `debate-ai-com` is the database that returned the overload. The telemetry query was not filtered to a second database.
