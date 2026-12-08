# Vendored CardMirror (assemble input)

Upstream [CardMirror](https://github.com/ant981228/cardmirror) source (also known as
Debate Editor upstream / [debate/debate-editor](https://github.com/debate/debate-editor)).

This tree used to be a git submodule, then a workspace package at
`packages/debate-editor-cm` (`@debate-ai/cardmirror`). It now lives under
`packages/debate-editor/vendor/cardmirror` so Codecov and Vitest only measure the
assembled runtime at `packages/debate-editor/src/**`.

| Path | Role |
| --- | --- |
| `src/` | Upstream CardMirror engine (ProseMirror schema, import/export, editor chrome) |
| `upstream.json` | Pin of the upstream commit this tree was ingested from |
| `tests/`, `apps/`, … | Upstream desktop/app/tooling trees kept for provenance; Debate AI does not build them |

`@debate-ai/editor` (`packages/debate-editor`) assembles this `src/` plus
`patches/debate-ai.patch` and `overlay/` into its committed `src/`, which is what the
site imports and what Vitest coverage exercises.

## Refreshing from upstream

1. Replace this tree with a newer CardMirror checkout at the desired commit (keep
   `upstream.json` and this README's monorepo notes, or rewrite `upstream.json`).
2. From `packages/debate-editor`, run `bun run sync-upstream` (rebase) so the patch and
   overlay land on the new pin, then commit `vendor/cardmirror`, `upstream.json`,
   `patches/`, and `overlay/` together.

## Coverage

Codecov ignores `packages/debate-editor/vendor/**`. Runtime coverage for the assembled
engine is under the `debate-editor` component only.
