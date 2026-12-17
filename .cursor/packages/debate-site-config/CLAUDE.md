# CLAUDE.md — `debate-site-config`

Published as **`@debate-ai/site-config`**: admin UI and pure helpers for editing
git-backed site config variables, plus a first-run empty-config gate.

## Boundaries

- **Here**: types, first-run detection (`needsFirstRunSetup`), TypeScript source
  patchers (`applyCodeLocator`, …), and the React editors (`SiteConfigEditor`,
  `FirstRunConfigGate`) with a local copy of shadcn primitives.
- **Not here**: GitHub / Cloudflare credentials, HTTP routes, or the field →
  locator registry. Those live in `apps/debate-web/lib/admin/site-config*.ts`
  and `/api/admin/site-config`.
- **Leaf package**: do not import other `debate-*` packages. The host wires it.

## Wiring

- `packages/platform/debate-webview` Admin → Config tabs render `SiteConfigEditor`.
- `FirstRunSiteConfigGate` mounts on the admin dashboard when
  `needsSetup` is true (required identity fields empty / placeholder).
- Save: POST `{ changes: { id, value }[], rebuild? }` → commit TS sources and/or
  apply Worker env vars, then optionally the same deploy workflow as
  Environment → rebuild.

## Tests

`test/empty.test.ts`, `test/patch.test.ts`. Run with
`bunx vitest run --project @debate-ai/site-config` from `apps/debate-web`.
