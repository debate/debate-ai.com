# @debate-ai/cardmirror

Vendored [CardMirror](https://github.com/ant981228/cardmirror) source (also known as
Debate Editor upstream / [debate/debate-editor](https://github.com/debate/debate-editor)).

This directory used to be a git submodule at `packages/debate-editor-cm`. It now lives
entirely inside the debate-ai.com monorepo so builds, tests, and Codecov no longer need
`git submodule update` for the editor.

| Path | Role |
| --- | --- |
| `src/` | Upstream CardMirror engine (ProseMirror schema, import/export, editor chrome) |
| `upstream.json` | Pin of the upstream commit this tree was ingested from |
| `tests/`, `apps/`, … | Upstream desktop/app/tooling trees kept for provenance; Debate AI does not build them |

`@debate-ai/editor` (`packages/debate-editor`) is the adapter: it assembles this `src/`
plus `patches/debate-ai.patch` and `overlay/` into its committed `src/`, which is what the
site imports and what Vitest coverage exercises.

## Refreshing from upstream

1. Replace this tree with a newer CardMirror checkout at the desired commit (keep
   `upstream.json` and this README's monorepo notes, or rewrite `upstream.json`).
2. From `packages/debate-editor`, run `bun run sync-upstream` (rebase) so the patch and
   overlay land on the new pin, then commit both packages together.

## Coverage

Codecov reports `packages/debate-editor-cm/src/**` under the `debate-editor-cm` component.
Runtime coverage for the assembled engine continues under `debate-editor`.
