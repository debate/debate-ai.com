# Conventions and General Rules

## Language and style

- TypeScript throughout, ESM. React for every UI package.
- Match the surrounding file's style — naming, import order, comment density.
  There is no repo-wide formatter enforcing it in CI. Vite+ includes Oxfmt, but
  this repo does not run a format gate.
- **Comments explain why, not what.** The valuable comments here record a
  constraint and its cause: why `keep_vars` must stay in `wrangler.jsonc`, why
  `packages/README.md` is excluded from the Vitest projects, why the web app's
  test project is registered inline with the `@/` alias. `vitest.config.ts` and
  `wrangler.jsonc` are the house style — copy that register.
- Keep package boundaries clean: import a sibling from its public entry point,
  never from its internals or its `src/`. The edges between the `debate-*`
  packages are documented in [overview.md](overview.md) — adding a new one is a
  decision, not a detail.

## Commits

Gitmoji + conventional commits, lowercase subject, imperative mood. Recent
history is the reference:

```
✨ feat(nav): make Ctrl/Cmd-Shift-Space a real app-wide command palette
⏰ feat(videos): make the weekly cron refresh view counts, not just scan for new videos
🐛 fix(cards): repair the merge that crashed /cards and /reason-editor
🐛 fix(shell): bound each chrome region so one crash can't 500 a route
```

Scope is the package or surface name without its `debate-` prefix.

## Pull requests

- Target `master`. One concern per PR; no drive-by refactors.
- **Before every commit and before opening a PR, run a build/CI dry-run and
  fix failures first.** Do not ship a red dry-run.
  - Always: `bun run typecheck && bun run coverage` (Tests workflow).
  - When the change can break the Workers build: also `bun run build`, or
    dispatch **Build** (`cloudflare-workers-deploy.yml`) with
    `deploy_production` unchecked (build + critical smoke, no migrate/deploy).
  - Leave production-only steps (`db:migrate:d1`, archive, deploy) out of the
    dry-run.
- Say what changed, why, and which packages are affected — especially if you
  touched `debate-search-evidence` or `debate-round`, which several packages
  build on, or a `ui/` primitive several surfaces copy.
- **Say explicitly if you changed `apps/debate-web-ext` or
  `apps/debate-native-wrapper`** — they are outside the workspace, so nothing in
  the root CI will catch a break.
- Include test results; screenshots for UI changes.
- If you could not run a check, say so and why.

## Tests

- **Ship unit-test updates with the code change.** Add or update tests for
  every behaviour change and bug fix in the same commit/PR so `bun run test`
  stays green — do not leave broken or missing coverage for a follow-up.
- **Package tests go in `packages/<dir>/test/`.** App tests go in
  `apps/debate-ai.com/lib/**/__tests__/`. Anywhere else and nothing runs them.
- One Vitest config for the whole repo, at `apps/debate-web/vitest.config.ts`
  — see [monorepo.md](monorepo.md). Don't add another. `bun run test` runs
  that config through `vp test`. Import test helpers from `vite-plus/test`.
- `bun run typecheck && bun run coverage` is exactly what the Tests workflow
  runs. The Build workflow's non-production dispatch is the Workers build
  dry-run (build + smoke, no migrate/deploy).
- Tests run under Node. Passing tests do **not** prove the code runs on a
  Cloudflare Worker; see [web-app.md](web-app.md).

## CI

| Workflow | Trigger | What it guards |
| --- | --- | --- |
| `test-packages.yml` (`Tests`) | push to `master`, PR | `bun install --frozen-lockfile --ignore-scripts`, `bun run typecheck`, `bun run coverage`, upload to Codecov |
| `cloudflare-workers-deploy.yml` (`Build`) | push to `master` (paths), or `workflow_dispatch` | Build + critical smoke; with `deploy_production` unchecked = dry-run (no migrate/deploy); production push also migrates D1 and deploys |
| `npm-publish-packages.yml` | manual (package directory + dist-tag) or a `<directory>@<version>` tag | Publishes any `@debate-ai/*` package from `packages/` |
| `build-native-app.yml` / `native-wrapper-updates.yml` | — | `apps/debate-native-wrapper` (Tauri), which the root Tests job never touches |
| `auto-merge-claude.yml` | PR | Auto-merge/approve on Claude PRs |
| `update-packages.yml` | weekly (Mon 16:00 UTC), manual | Runs `.github/scripts/update-dependencies.ts` (`bun update --latest` everywhere) and opens a `chore(deps)` PR. A package keeps a deliberate pin by listing it under `"updatePins"` in its `package.json` (`name → reason`); the job writes those specs back after updating. `debate-api-client` pins `@hey-api/openapi-ts` and `api2ai` this way |

## Publishing

Every package under `packages/` is public and named under the **`@debate-ai/`**
scope, with `publishConfig.access: "public"`, `files`, and repository metadata.
Nothing publishes on its own: someone runs `npm-publish-packages.yml` (or
`npm-release.yml` for `debate-api-client`) or pushes a `<directory>@<version>`
tag. The workflow packs with `bun pm pack`, which rewrites `workspace:*`
dependencies to real versions, so publish a package's `@debate-ai/*` dependencies
first. Most packages ship TypeScript source (`main: ./src/index.ts`), so
consumers need a TS-aware bundler. The repo root and everything under `apps/`
stay `"private": true`. A new package must be named `@debate-ai/<name>`.

## Security and user data

- Never commit secrets, credentials or API keys. Worker secrets go in via
  `wrangler secret put`, or `bun run secrets:upload` for staging
  `d-ebate-app` and production `debate-ai-com`.
- **This product's users include minors** — high-school debaters. Team rosters,
  prep notes, speech recordings and round history are personal data. Do not add
  logging that captures speech content, recordings, or identifiable round data,
  and do not widen a sharing default.
- Uploaded evidence files (`.docx`, including encrypted Verbatim files) are
  untrusted input. `debate-card-parser` and `debate-editor` parse them — treat
  malformed and hostile documents as expected, not exceptional.
