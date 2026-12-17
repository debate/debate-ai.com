# Vendored Debate Editor (CardMirror) upstream

Upstream: [ant981228/cardmirror](https://github.com/ant981228/cardmirror)
(fork also at [debate/debate-editor](https://github.com/debate/debate-editor)).

The parts Debate AI runs are assembled into `../src/` by
`../scripts/sync-upstream.mjs` from:

1. The committed CardMirror tree at `vendor/cardmirror/` (formerly the
   standalone workspace package `packages/debate-editor-cm`) at the commit in
   `../upstream.json`
2. `../patches/debate-ai.patch`
3. `../overlay/`

`../src/` is committed (like `packages/debate-tabroom/src/`) so coverage and CI
map executed lines to tracked files without any git submodule checkout. Re-run
`bun run assemble` after refreshing the vendored tree, then commit the refreshed
`src/`.

Codecov measures only `packages/debate-editor/src/**` (the assembled runtime).
`vendor/cardmirror/src/**` is upstream input for assemble — not a second
coverage component.
