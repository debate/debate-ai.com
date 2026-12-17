# debate-tabroom

Vendored [Tabroom](https://github.com/debate/debate-tournaments) (also known as
`debate-tournament-tabroom`) — the reachable API subset Debate AI imports —
as a first-class package under `packages/` so Codecov can map coverage the same
way it does for every other workspace package.

## Layout

| Path | Role |
|---|---|
| `src/` | Synced Tabroom tree (`indexcards/`, `types/`, license) |
| `test/` | Unit tests **outside** `src/`, so they exercise vendored lines without living inside the upstream tree |
| `upstream.json` | Pin of the upstream commit this `src/` was built from |

`@debate-ai/tournaments` depends on this package and mounts its routers. Do not
edit `src/` by hand — refresh it with
`packages/tournaments/debate-tournaments`'s `bun run sync-upstream` (writes here via
`vendorDir`).

## Tests

```bash
bun run test
bun run coverage
```
