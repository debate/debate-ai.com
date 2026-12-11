<!-- BEGIN:turborepo-agent-rules -->

# This is NOT the Turborepo you know

Turborepo configuration, task behavior, and CLI commands can vary between installed versions and may differ from your training data. Resolve the `turbo` package from this file's directory or relevant workspace; in monorepos, it may not be visible from the repository root. For example, run `node -p "require.resolve('turbo/package.json')"` from a workspace that depends on `turbo`.

Read `docs/README.md` inside that installed package first, then read the relevant pages from its `docs/` directory before changing Turborepo configuration or commands. Heed deprecation notices. These bundled docs match the installed package version and are available without network access.

This block is written and re-added by `turbo` before repository-scoped commands when an AI agent is detected. In the Turborepo source repository, its template is defined in `crates/turborepo-cli/src/cli/agent_guidance.rs`. Removing the managed block while updates are enabled means a later qualifying invocation will add it again. Set `"agentGuidance": false` in the root `turbo.json` or `turbo.jsonc` to opt out; this does not remove an existing block. Keep the block committed with your work to avoid an uncommitted change on the next agent invocation.
<!-- END:turborepo-agent-rules -->

# AGENTS.md — Debate AI

Orientation for agents working in this repository. Read this first; the
detailed notes live in [`.claude/architecture/`](.claude/architecture/) and are
linked from each section below.

Cross-tool layout: this file is canonical. `CLAUDE.md` and `GEMINI.md` are
relative-symlink adapters to this file. Cursor loads this `AGENTS.md` directly
and also applies project rules under [`.cursor/rules/`](.cursor/rules/) (`.mdc`
mirrors of the `.claude` architecture / app / package notes, with frontmatter).
There are currently no project `.claude/skills`, `.claude/commands`, or
`.claude/agents` to mirror into `.cursor/`; Cursor would also load
`.claude/skills` if added later. Prefer editing the `.claude` note, then refresh
the matching `.cursor/rules/*.mdc` via
`.github/scripts/sync-cursor-rules-from-claude.mjs`. Do not invent User Rules
from `~/.claude` here. No project `.mcp.json` is present.

A **Bun + Turborepo monorepo**. One product for competitive debaters (PF, LD,
Policy) — evidence research, card editing, live round flowing, practice against
an AI opponent, timers and a video library — shipped as a Next.js app on
Cloudflare Workers at [debate-ai.com](https://debate-ai.com), plus a browser
extension and a native wrapper.

## Ground rules

1. **Bun, never npm or yarn.** `packageManager` pins `bun@1.4.5`. Commit
 `bun.lock` when it changes. (Several package scripts still say `npm run …`
 internally — that is stale; use `bun`.)
2. **Find the owning package before you edit.** Nearly every feature lives in a
   `packages/debate-*` library and is merely *mounted* by a route in the app.
   See [`architecture/overview.md`](.claude/architecture/overview.md).
3. **The directory name is often not the package name.** `debate-flow` publishes
   as `debate-flow-ebb`, `debate-search-evidence` as `debate-research-evidence`,
   `debate-practice-drills` as `debate-practice-rounds`,
   `debate-round-practice-ai` as `debate-practice-vs-ai`, and
   `debate-contributor-progress` as `debate-community`. Turbo filters take the
   **package name**.
4. **Only `apps/debate-ai.com` is a workspace.** `apps/debate-native-wrapper`
   and `apps/debate-web-ext` are deliberately outside the workspace globs — a
   root `bun install` does not install them. See
   [`architecture/monorepo.md`](.claude/architecture/monorepo.md).
5. **Tests live in each package's `test/` folder**, and there is exactly one
   Vitest config for the whole repo, at `apps/debate-web/vitest.config.ts`.
   The root is kept free of tool configs on purpose — don't add one.
6. **Update unit tests in the same change as the code.** Every behaviour
   change or bug fix lands with matching test updates so `bun run test`
   stays green — do not defer broken or missing coverage to a follow-up.
   Details: [`architecture/conventions.md`](.claude/architecture/conventions.md)
   (Tests).
7. **Respect package boundaries.** Import from a package's public entry point,
   never reach into its internals. The dependency edges between the
   `debate-*` packages are real and documented — read them before adding one.
8. **Every feature has two docs**, both in `packages/debate-help-docs`: a
   user-facing page under `content/docs/features/` and an engineering note
   under `content/docs/internals/`. Behaviour changes update both, and the
   internals "Known gaps" lists are cited from ~150 places in the code. There
   is no root `docs/` folder — do not recreate one. See
   [`architecture/documentation.md`](.claude/architecture/documentation.md).
9. **Never commit secrets**, credentials, API keys, or build output.
10. **Do not restore deleted `drizzle/` or `docs/` folders.** The root `docs/`,
   `apps/debate-ai.com/docs/` and `apps/debate-ai.com/drizzle/` were removed
   on purpose. Don't recreate them, `git checkout` them from history, or
   regenerate migrations into them — even if an older note, script or config
   still refers to them.
11. **Before committing or opening a PR, run a build/CI dry-run and fix
   failures first.** See [Before you open a PR](#before-you-open-a-pr).

## Where things live

| You want to change… | Go to |
| --- | --- |
| Evidence search, card scoring, review queue | `packages/debate-search-evidence` |
| The card editor (Debate Editor / ProseMirror, `.docx` interop) | `packages/debate-editor` |
| Parsing Verbatim `.docx` / HTML into cards | `packages/debate-card-parser` |
| The live round workspace (FIAT), flow grid, round setup | `packages/debate-round` |
| The `ebb` flow editor embedded in a round | `packages/debate-flow` |
| Practice drills, AI coach, AI judge | `packages/debate-practice-drills` |
| Prediction markets: pricing, payouts, settlement rules | `packages/debate-predictions` |
| Selling files: wallets, $10 / $20 Stripe top-ups, paid previews | `packages/debate-file-market` |
| A full timed round vs. an AI opponent | `packages/debate-round-practice-ai` |
| Transactional emails (React Email templates) | `packages/debate-emails` |
| Speech/prep timers and the in-round recorder | `packages/debate-timer` |
| The video library (LEARN) | `packages/debate-videos` |
| Video admin: round queue, YouTube sync, the video data sync | `packages/debate-videos-admin` |
| Rankings leaderboard, team/school profiles, team labels | `packages/debate-rankings` (`./leaderboard`) |
| US News school ranks, school fuzzy search, wordmark logos | `packages/school-rank` |
| Team prep, task inbox, prep room | `packages/debate-team-collaboration` |
| Leaderboards, quests, contributor awards | `packages/debate-contributor-progress` |
| AI prompts for speeches and flows | `packages/debate-speech-writer` |
| Reading-mode logic shared by the extension and docs (marks, Ask/Suggest prompts) | `packages/debate-reading-mode` |
| The REASON docs sidebar, file manager, editor screen, Topic Starters | `packages/debate-reason-docs` |
| The QwkSearch research workspace (`/doc`), its settings, QwkSearch sign-in | `packages/debate-qwksearch` |
| A shared data type and its field docs | the package that owns that domain (e.g. cards in `debate-card-parser`, timers and flow records in `debate-timer`, video feed in `debate-videos`, topics in `debate-rankings`) |
| UI primitives (`button`, `card`, `dialog`, `cn`, loaders) | the package's own `src/ui/` — there is no shared UI package; copy what you need |
| Routes, `/api`, auth, D1 schema, the Worker | `apps/debate-ai.com` |
| User-facing documentation | `packages/debate-help-docs` |
| Developer docs: setup, table reference, package READMEs, feature internals (site at `/docs/dev`) | `packages/debate-help-docs/dev-docs` |
| Paper to Web AI: PDF / paper / link → Synergy Slayer-style MDX, AI outlines (standalone CLI + widget) | `packages/paper-to-web` |
| The generic, publishable app sidebar (no debate code) | `packages/shadcn-sidebar` |

Full map: [`architecture/overview.md`](.claude/architecture/overview.md).

## Commands

```bash
bun install
bun run dev                    # turbo dev
bun run dev:web                # just the web app
bun run build                  # @debate-ai/web (Workers Builds from root)
bun run build:all              # full monorepo turbo build
bun run start / deploy / preview  # forward to apps/debate-web
bun run typecheck
bun run test                   # one Vitest run across every package
bun run coverage               # merged coverage/lcov.info
```

## Before you open a PR

- **Run a build/CI dry-run before every commit and before opening a PR; fix
  failures before shipping.** Do not commit or open a PR with a red dry-run.
  - **Tests CI (required for every change):**
    `bun run typecheck && bun run coverage` — that is what
    `.github/workflows/test-packages.yml` runs.
  - **Build dry-run (when you touch the web app, packages it bundles, or
    deploy/smoke scripts):** locally `bun run build` (root → `@debate-ai/web`).
    Closest Actions equivalent: dispatch **Build**
    (`.github/workflows/cloudflare-workers-deploy.yml`) with
    `deploy_production` left unchecked — that builds and runs the critical
    smoke checks and stops before D1 migrate / R2 upload / `wrangler deploy`.
  - Skip production-only steps (`db:migrate:d1`, archive upload, deploy) in
    the dry-run; those run only when shipping to production.
  - If a check cannot run in the environment, say so in the PR and why.
- Update `packages/README.md` when a package's purpose or dependencies change;
  it is the index everyone reads first, and the docs site publishes it.
- Update the package's own note under `.cursor/` (mirrored into
  `.cursor/rules/`) when its boundaries change.
- Commit style is **gitmoji + conventional commits**:
  `✨ feat(scope): what changed`. See
  [`architecture/conventions.md`](.cursor/architecture/conventions.md).
- Target `master`. Keep the PR focused; no drive-by refactors.

## Detailed notes

| Note | Covers |
| --- | --- |
| [overview.md](.claude/architecture/overview.md) | The product, every package, and the dependency edges between them |
| [monorepo.md](.claude/architecture/monorepo.md) | Workspaces, the apps that aren't workspaces, turbo, the single Vitest config |
| [web-app.md](.claude/architecture/web-app.md) | The deployed Cloudflare app: Worker, D1, crons, the service worker, deploy |
| [documentation.md](.claude/architecture/documentation.md) | Where docs live, the two-tier features/internals model, how `/docs` is built into the app, and the two MDX traps |
| [conventions.md](.claude/architecture/conventions.md) | Code style, commits, PRs, CI, publishing, security |

## Per-workspace notes

Every app and package keeps its own note. They live under `.claude/`
mirroring the workspace path — `packages/debate-round` is documented in
`.claude/packages/debate-round/CLAUDE.md` — so detailed workspace notes sit in
one tree rather than beside the source. Root instructions stay in this file.

| Workspace | Note |
| --- | --- |
| `apps/debate-ai.com` | [.claude/apps/debate-ai.com/CLAUDE.md](.claude/apps/debate-ai.com/CLAUDE.md) |
| `apps/debate-native-wrapper` | [.claude/apps/debate-native-wrapper/CLAUDE.md](.claude/apps/debate-native-wrapper/CLAUDE.md) |
| `apps/debate-web-ext` | [.claude/apps/debate-web-ext/CLAUDE.md](.claude/apps/debate-web-ext/CLAUDE.md) |
| `packages/debate-api-client` | [.claude/packages/debate-api-client/CLAUDE.md](.claude/packages/debate-api-client/CLAUDE.md) |
| `packages/debate-card-parser` | [.claude/packages/debate-card-parser/CLAUDE.md](.claude/packages/debate-card-parser/CLAUDE.md) |
| `packages/debate-contributor-progress` | [.claude/packages/debate-contributor-progress/CLAUDE.md](.claude/packages/debate-contributor-progress/CLAUDE.md) |
| `packages/debate-editor` | [.claude/packages/debate-editor/CLAUDE.md](.claude/packages/debate-editor/CLAUDE.md) |
| `packages/debate-emails` | [.claude/packages/debate-emails/CLAUDE.md](.claude/packages/debate-emails/CLAUDE.md) |
| `packages/debate-file-market` | [.claude/packages/debate-file-market/CLAUDE.md](.claude/packages/debate-file-market/CLAUDE.md) |
| `packages/debate-flow` | [.claude/packages/debate-flow/CLAUDE.md](.claude/packages/debate-flow/CLAUDE.md) |
| `packages/debate-help-docs` | [.claude/packages/debate-help-docs/CLAUDE.md](.claude/packages/debate-help-docs/CLAUDE.md) |
| `packages/debate-help-docs/dev-docs` | [.claude/packages/dev-docs/CLAUDE.md](.claude/packages/dev-docs/CLAUDE.md) |
| `packages/debate-practice-drills` | [.claude/packages/debate-practice-drills/CLAUDE.md](.claude/packages/debate-practice-drills/CLAUDE.md) |
| `packages/debate-predictions` | [.claude/packages/debate-predictions/CLAUDE.md](.claude/packages/debate-predictions/CLAUDE.md) |
| `packages/debate-round-practice-ai` | [.claude/packages/debate-round-practice-ai/CLAUDE.md](.claude/packages/debate-round-practice-ai/CLAUDE.md) |
| `packages/debate-qwksearch` | [.claude/packages/debate-qwksearch/CLAUDE.md](.claude/packages/debate-qwksearch/CLAUDE.md) |
| `packages/debate-reading-mode` | [.claude/packages/debate-reading-mode/CLAUDE.md](.claude/packages/debate-reading-mode/CLAUDE.md) |
| `packages/debate-reason-docs` | [.claude/packages/debate-reason-docs/CLAUDE.md](.claude/packages/debate-reason-docs/CLAUDE.md) |
| `packages/debate-round` | [.claude/packages/debate-round/CLAUDE.md](.claude/packages/debate-round/CLAUDE.md) |
| `packages/debate-search-evidence` | [.claude/packages/debate-search-evidence/CLAUDE.md](.claude/packages/debate-search-evidence/CLAUDE.md) |
| `packages/debate-speech-writer` | [.claude/packages/debate-speech-writer/CLAUDE.md](.claude/packages/debate-speech-writer/CLAUDE.md) |
| `packages/debate-team-collaboration` | [.claude/packages/debate-team-collaboration/CLAUDE.md](.claude/packages/debate-team-collaboration/CLAUDE.md) |
| `packages/debate-timer` | [.claude/packages/debate-timer/CLAUDE.md](.claude/packages/debate-timer/CLAUDE.md) |
| `packages/debate-videos` | [.claude/packages/debate-videos/CLAUDE.md](.claude/packages/debate-videos/CLAUDE.md) |
| `packages/debate-videos-admin` | [.claude/packages/debate-videos-admin/CLAUDE.md](.claude/packages/debate-videos-admin/CLAUDE.md) |
| `packages/debate-rankings` | [.claude/packages/debate-rankings/CLAUDE.md](.claude/packages/debate-rankings/CLAUDE.md) |
| `packages/paper-to-web` | [.claude/packages/paper-to-web/CLAUDE.md](.claude/packages/paper-to-web/CLAUDE.md) |
| `packages/school-rank` | [.claude/packages/school-rank/CLAUDE.md](.claude/packages/school-rank/CLAUDE.md) |
| `packages/shadcn-sidebar` | [.claude/packages/shadcn-sidebar/CLAUDE.md](.claude/packages/shadcn-sidebar/CLAUDE.md) |
