# Vendored Debate Editor (CardMirror) upstream

Upstream: [debate/debate-editor](https://github.com/debate/debate-editor)
(fork of [ant981228/cardmirror](https://github.com/ant981228/cardmirror)).

The parts Debate AI runs are assembled into `../src/` by
`../scripts/sync-upstream.mjs` from:

1. This package's git submodule `packages/debate-editor-cm` at the commit in
   `../upstream.json`
2. `../patches/debate-ai.patch`
3. `../overlay/`

`../src/` is committed (like `debate-tournaments/vendor/tabroom-build/`) so
coverage and CI do not depend on a submodule checkout to map executed lines to
tracked files. Re-run `bun run assemble` after moving the submodule, then
commit the refreshed `src/`.
