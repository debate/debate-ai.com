# Monorepo Mechanics

## Workspaces

```json
"workspaces": [
  "packages/*/*",
  "!packages/rankings/debate-rankings-sync-data",
  "!packages/tournaments/debate-tournaments-tabroom",
  "!packages/research/debate-editor-cardmirror",
  "apps/*"
]
```

Packages live under **domain folders** (`packages/<domain>/<pkg>`): `research`,
`round`, `practice`, `videos`, `rankings`, `tournaments`, `community`,
`platform`. The workspace glob is `packages/*/*` so those domain folders are
not themselves packages. Three git submodules (rankings sync data, CardMirror
upstream clone, Tabroom upstream clone) are excluded from the workspace.

`apps/*` includes `debate-web` and `debate-browser-ext`. **`apps/debate-native-wrapper`
is outside the workspace on purpose** — a root `bun install` does not install
it, turbo does not fan out into it, and the root test run never reaches its
Rust suite. It has its own CI (`native-wrapper-ci.yml`,
`native-wrapper-release.yml`) and is installed and built from inside its own
directory.

If you change it, say so explicitly in the PR: nothing at the root will catch
a break.

`apps/debate-web-ext` joined the workspace when its Options page started
mounting `debate-webview` — sharing a workspace package is the whole reason,
since a `file:` dependency cannot resolve that package's own `workspace:*`
deps. Two consequences worth knowing before touching it:

- It is pinned to **React 18** while everything else is on 19, and bun's
  isolated `node_modules` gives a shared package its own resolution of `react`.
  The extension dedupes `react`/`react-dom` in `wxt.config.ts` (for the bundle)
  and in `tsconfig.json`'s `paths` (for types). Remove either and you get
  "invalid hook call" at runtime and "not a valid JSX element type" on every
  lucide icon at build time.
- It has no `postinstall`. `wxt prepare` runs from its `typecheck`/`dev`/
  `build` scripts instead, so a root install never runs this app's scripts.

The root `typecheck` does now reach it, which is one less thing nothing at the
root catches.

## Root `dependencies`

Unusually, the root `package.json` carries real runtime dependencies
(`grab-url`, `linkedom`, `htmlparser2`, `jszip`, `docx-preview`,
`@cloudflare/vite-plugin`) rather than only devDependencies, plus an
`overrides` entry pinning `@ricky0123/vad-web`. They are hoisted for the
packages that share them. Before adding a dependency to the root, check whether
it belongs in the one package that uses it.

## Packages are consumed as source, not `dist`

Unlike the sibling repos, almost every package here points `main` straight at
its TypeScript source (`./src/index.ts`, or a `.tsx` entry for
`debate-editor` and `debate-flow`). There is **no build step to forget** — an
edit to `packages/round/debate-round/src` is live in the app immediately.

The one exception is **`debate-api-client`**, which is built (`./dist/index.js`)
because it publishes to npm. Rebuild that one after editing it.

A few packages expose subpath exports rather than a single barrel — import from
the subpath, not through the internals:

| Package | Subpaths |
| --- | --- |
| `debate-editor` | `./engine`, `./settings`, `./settings-ui`, `./settings-categories`, `./collab-bridge`, `./styles.css` |
| `debate-flow` | `./settings-panel`, `./store`, `./tools`, `./tooltip`, `./styles/ebb-scope.css` |
| `debate-round-practice-ai` | `./backend`, `./client`, `./ui` |

## Names

Turbo filters take the **package name**, and five directories don't match:

| Directory | Package name |
| --- | --- |
| `debate-contributor-progress` | `debate-community` |
| `debate-flow` | `debate-flow-ebb` |
| `debate-practice-drills` | `debate-practice-rounds` |
| `debate-round-practice-ai` | `debate-practice-vs-ai` |
| `debate-search-evidence` | `debate-research-evidence` |

## Turbo task graph

| Task | Notes |
| --- | --- |
| `build` | `dependsOn: ["^build"]`; outputs `dist/`, `.next/` (minus cache) |
| `typecheck` | `dependsOn: ["^typecheck"]` — note it chains typecheck, not build |
| `test` | `dependsOn: ["^build"]`, no outputs |
| `coverage` | `dependsOn: ["^build"]`; outputs `coverage/` |
| `dev` | `cache: false`, `persistent: true` |

Root Cloudflare / web boot scripts (`build`, `start`, `deploy`, `preview`,
`deploy:staging`) and the `dev:web` / `build:web` shortcuts all target
`@debate-ai/web` (the `apps/debate-web` package) so Workers Builds can run
from the repo root without `cd`. `build` / `build:web` go through turbo;
`start` / `deploy` / `preview` / `deploy:staging` / `secrets:upload` use
`bun run --filter=@debate-ai/web …`. The full monorepo turbo build lives at
`build:all`. `root-scripts.test.ts` in `apps/debate-web/lib/__tests__/` fails
if those names drift.

`dev:editor` and `build:editor` filter to **`reason-editor`, which is not a
package in this repo** — the editor package is `debate-editor`. Those two
scripts match nothing and exit without doing anything; they are stale, not a
workflow you are missing.

## Vite+ (`vp`)

The workspace uses Vite+ 1.11.1 as the Vite/Vitest CLI. `bun run test` and
`bun run coverage` invoke `vp test` against `apps/debate-web/vitest.config.ts`.
Test files import from `vite-plus/test` rather than `vitest`. The `vite` and
`vitest` packages resolve through the root `catalog` to
`@voidzero-dev/vite-plus-core` and the Vitest version Vite+ bundles.

Bun stays the package manager (`packageManager`: `bun@1.4.5`). Turbo stays the
task runner: `vp migrate` left `turbo.json` alone because `vp run` does not
read Turborepo configuration. Production still builds with `vinext build`
through `turbo build --filter=@debate-ai/web`. CI still installs with
`bun install` and runs `bun run typecheck && bun run coverage`.

Root `vite.config.ts` exists so `vp check` / `vp lint` / `vp fmt` have a
config. It is not a second Vitest config. CardMirror under
`packages/research/debate-editor/vendor/` is left on upstream `vitest`
imports; that tree is assemble input, not a workspace package.

`apps/debate-native-wrapper` sits outside the workspace, so it pins
`vite-plus@1.11.1` directly rather than using `catalog:`.

## One Vitest config for the whole repo

There is exactly one, and it is **not** at the root:
`apps/debate-web/vitest.config.ts`. Do not add a root `vitest.config.ts`, and
do not add per-package ones. The root `vite.config.ts` is Vite+ lint/fmt
config only.

How it works:

- `root` is pinned to the repo root, so the globs resolve the same way no matter
  which directory Vitest runs from.
- Every `packages/<domain>/*` directory is registered as a **project**, so one
  `bun run test` runs each package's **`test/` folder** and one
  `bun run coverage` produces a single merged `coverage/lcov.info`.
- Upstream sync clones under `packages/<domain>/` are excluded from projects
  (rankings sync data, CardMirror clone, Tabroom clone).
- The web app is registered **inline** as an extra project — it has no `test/`
  folder, but parts of `apps/debate-web/lib` are plain Node libraries worth
  unit testing (the D1 read-replication session wrapper, for one). That project
  carries the app's own `@/` alias so a module under test resolves imports the
  way the app does, and includes `.tsx` as well as `.ts` because the shell's
  error boundary is only meaningful as a rendered tree.

Consequences for you:

- **Put a package's tests in `packages/<domain>/<dir>/test/`.** A test somewhere
  else is not picked up by anything.
- **App tests go in `apps/debate-web/lib/**/__tests__/*.test.ts(x)`** — that
  is the only include pattern for the app.
- Coverage counts `packages/<domain>/*/src/**/*.{ts,tsx}` only; `debate-rankings`'s
  `data/` is excluded as pure assets. Debate Editor coverage is the assembled
  `packages/research/debate-editor/src/**` only — CardMirror upstream under
  `packages/research/debate-editor/vendor/cardmirror` is assemble input and ignored.

## CI

`test.yml`, on push to `master` and on PRs:

```bash
bun install --ignore-scripts
bun run typecheck      # every package
bun run coverage       # every package's suite, merged
```

Then upload to Codecov and as an artifact. Running those two commands locally is
running CI.
