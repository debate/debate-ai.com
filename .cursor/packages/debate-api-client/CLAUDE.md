# CLAUDE.md — `debate-api-client`

**The only published package in this repo.** A typed SDK for the
[Debate AI API](https://debate-ai.com/api), **generated** from
`packages/platform/debate-api-client/debate-openapi.yml` with Hey API.

## Two things that make this package unusual

1. **It never throws on an HTTP error.** Every operation resolves to
   `{ data?, error? }`. A `try/catch` around a call is dead code, and code that
   waits for a rejected promise on a 4xx will treat a failure as success. Check
   `error` first, always.
2. **Calls run through [`grab-url`](https://grab.js.org), not fetch or axios** —
   so every operation gets caching, retries, rate limiting and request dedupe
   for free. Do not swap in a bare `fetch` to "simplify" a call; you lose all
   four silently.

## Do not hand-edit the generated SDK

One function per `operationId`, generated. To change the client:

1. Change the route in `apps/debate-ai.com/app/api/…`.
2. Update `packages/platform/debate-api-client/debate-openapi.yml`.
3. Regenerate, and commit the result with the same change.

Hand-written helpers go in a separate file, never inside the generated ones.

## The MCP tool list is generated too

`mcp-tools.json` (exported as `@debate-ai/api-client/mcp-tools.json`) is the
tool list of the MCP server the web app hosts at `/api/mcp`
(`apps/debate-web/lib/mcp/server.ts`). `scripts/mcp-tools.ts` builds it from
the spec with api2ai's `extractTools` (pinned to `api2ai@1.0.6`: every later
release on npm ships only a README, no code). After any spec change run
`bun run generate:mcp` and commit the JSON with it — `test/mcp-tools.test.ts`
fails while it is stale. Admin, Auth and MCP-tagged operations are left out.

## Build and tests

This is the one package with a **build step** (`main: ./dist/index.js`) because
it publishes. Rebuild after editing. Tests live in `test/`.

`@hey-api/openapi-ts` is pinned to an exact `0.0.0-next-*` build: stable
`0.99.0` crashes under TypeScript 7 (`ts.SyntaxKind.AnyKeyword`). Do not bump
back to `^0.99.0` until a stable Hey API release drops the compiler-API
dependency. `test/generate.test.ts` dry-runs codegen to catch a bad pin.

Publishing is manual: the `npm-release.yml` workflow, run by hand with a
dist-tag input.
