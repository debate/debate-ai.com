# 2026-12-17 — Tests died in bun install on a missing Radix tarball

## Verdict

This is an npm registry gap, not a defect in the Worker and not a change introduced by `3259bbc68`. No application code was changed.

`bun install --frozen-lockfile` failed because the registry advertised `@radix-ui/react-menu@2.3.1` and several parent packages already depend on that exact version, while `GET` of its tarball returns `404 {"error":"Not found"}`. The same minute, caret ranges in this repo were able to select those parents. `bun.lock` is gitignored on purpose, so the frozen install re-resolves on every run and followed the new versions.

## What fired this run

GitHub Actions run [50183641274](https://github.com/debate/debate-ai.com/actions/runs/50183641274) (Tests, `test-packages.yml`) on `3259bbc683245838193d1d967cf2b9c87aaee029`, conclusion `failure`. The only commit since the previous green run is `Update README.md` (badge label edits). The job died in **Install dependencies** at 2026-12-17 23:30:49 UTC. Typecheck, Vitest, and Codecov were skipped.

The previous Tests run on the parent, [50179434126](https://github.com/debate/debate-ai.com/actions/runs/50179434126) (`0f57f130`), succeeded. It finished at 23:19 UTC, before this Radix publish wave.

Workers Observability Issues (`GET /accounts/{account_id}/workers/observability/issues`, including with `service=debate-ai-com` and with no service filter) returned **0 issues**. There is no issue id, fingerprint, or stack to map. The failure is the install log, not a Worker exception.

## Install failure

| Field | Value |
| --- | --- |
| Worker | none — the job never built or deployed |
| Step | Install dependencies |
| Command | `bun install --frozen-lockfile --ignore-scripts` (Bun 1.4.3) |
| When | 2026-12-17 23:30:36–23:30:49 UTC |

Bun's resolution errors, in the order logged:

```
error: No version matching "1.3.5" found for specifier "@radix-ui/react-focus-scope" (but package exists)
error: No version matching "2.3.1" found for specifier "@radix-ui/react-menu" (but package exists)
error: No version matching "1.3.1" found for specifier "@radix-ui/react-portal" (but package exists)
error: No version matching "1.2.17" found for specifier "@radix-ui/react-visually-hidden" (but package exists)
error: No version matching "2.2.4" found for specifier "@radix-ui/react-primitive" (but package exists)
```

A duplicate `"jsdom"` key in the root `package.json` `overrides` was a warning on the same line range. Install continued past it. It is not the exit code.

## What the registry had at 23:30:49 UTC

These parents were already published and declare the missing versions as exact dependencies. `radix-ui@1.9.1` lists all five. It is the version `radix-ui@^1.8.4` resolves to once it exists. npm's `time` for `1.9.1` is 23:31:01 UTC, twelve seconds after the job exited; the component parents below were already on the registry while the install was resolving.

| Package | Published (npm `time`) | Depends on |
| --- | --- | --- |
| `@radix-ui/react-dropdown-menu@2.3.1` | 23:29:48 | `@radix-ui/react-menu@2.3.1` |
| `@radix-ui/react-popover@1.4.1` | 23:29:54 | focus-scope `1.3.5`, portal `1.3.1`, primitive `2.2.4` |
| `@radix-ui/react-select@2.5.1` | 23:30:02 | focus-scope `1.3.5`, portal `1.3.1`, visually-hidden `1.2.17`, primitive `2.2.4` |
| `@radix-ui/react-dialog@1.3.6` | 23:30:19 | focus-scope `1.3.5`, portal `1.3.1`, primitive `2.2.4` |
| `@radix-ui/react-tooltip@1.5.1` | 23:30:37 | focus-scope `1.3.5`, portal `1.3.1`, visually-hidden `1.2.17`, primitive `2.2.4` |
| `radix-ui@1.9.1` | 23:31:01 | all five of the specifiers above, including `menu@2.3.1` |

The five dependency versions landed after the job had already failed:

| Specifier | npm `time` | Tarball after 23:34 UTC |
| --- | --- | --- |
| `@radix-ui/react-visually-hidden@1.2.17` | 23:30:38 | 200 |
| `@radix-ui/react-portal@1.3.1` | 23:31:26 | 200 |
| `@radix-ui/react-focus-scope@1.3.5` | 23:32:20 | 200 |
| `@radix-ui/react-primitive@2.2.4` | 23:32:27 | 200 |
| `@radix-ui/react-menu@2.3.1` | 23:33:23 | **404** `{"error":"Not found"}` |

`@radix-ui/react-menu@2.3.0` (the dependency of `radix-ui@1.9.0`, published 2026-12-16) still returns 200. The `2.3.1` packument entry exists and names `https://registry.npmjs.org/@radix-ui/react-menu/-/react-menu-2.3.1.tgz`, and that URL is the 404. A later install that selects `radix-ui@1.9.1` still cannot fetch `menu@2.3.1`.

## How this repo selects those versions

`bun.lock` / `bun.lockb` are listed in `.gitignore` ("bun lockfiles are intentionally not committed"). `--frozen-lockfile` therefore does not replay a previous resolution. The workflow comment on that step describes the same failure mode for `@ai-sdk/*`: a caret floats to a release whose tarball is not on the registry yet, and install exits before Vitest.

Ranges that can select the broken parents:

- `radix-ui@^1.8.4` in `apps/debate-web/package.json`, `packages/tournaments/debate-tournaments/package.json`, and `packages/round/debate-timer/package.json`. Before 23:31 this resolved to `1.9.0` (dependencies that exist). After `1.9.1` it requires `menu@2.3.1`.
- `@radix-ui/react-select@^2.4.4`, `@radix-ui/react-tooltip@^1.4.4`, `@radix-ui/react-tabs@^1.2.4`, `@radix-ui/react-dialog@^1.3.4`, and `@radix-ui/react-popover@^1.3.4` in workspace `package.json` files. Those carets reach `select@2.5.1`, `tooltip@1.5.1`, `tabs@1.2.6`, `dialog@1.3.6`, and `popover@1.4.1`.

Direct `@radix-ui/react-dropdown-menu` and `@radix-ui/react-menubar` dependencies in this repo are exact (`2.2.4` and `1.2.4`). They do not ask for `menu@2.3.1`. The umbrella `radix-ui@1.9.1` does.

## Why this stays an analysis

The README commit did not change a dependency. Pinning `radix-ui` to `1.9.0` (or overriding `@radix-ui/react-menu` to `2.3.0`) would edit `package.json`, which this response is not allowed to do, and it would paper over a tarball npm has not published. There is no source frame to patch: install exited before typecheck.

A rerun of the same SHA is not assumed to pass. Four of the five tarballs appeared within about two minutes. `menu@2.3.1` still 404s, and `radix-ui@^1.8.4` now resolves to the release that requires it.

## Production

This push does not match the path filters on `cloudflare-workers-deploy.yml` (`apps/**`, `packages/**`, and three deploy scripts). README-only commits do not start that workflow, so this SHA did not migrate or deploy.

Telemetry for `debate-ai-com` from 22:30–23:50 UTC is the same set already recorded today: HTTP 401, `D1 DB is overloaded. Too many resources consumed within a 10 second window`, HTTP 503, benign `duplicate column name` alters, schema-check deadlines, and `The specified key does not exist.` Nothing in that window is a new exception type, and nothing shares a request id with the GitHub job.

## Assumption about production configuration

`https://debate-ai.com` is served by the Worker script `debate-ai-com`, matching `apps/debate-web/wrangler.jsonc` `name`. This note assumes that script was still the previous deployment at 23:30 UTC, because this commit's Tests job failed before any build and the Build workflow's path filters exclude `README.md`. No binding, secret, or `wrangler.jsonc` value was read as changed.
