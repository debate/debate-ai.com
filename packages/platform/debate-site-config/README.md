# `@debate-ai/site-config`

Admin UI and pure helpers for adjusting **git-backed site config variables** — the site name, domain, support email, Stripe Payment Links, plan limits, and rate limits — then committing those values into TypeScript source (or applying environment variables) and redeploying.

Debate AI mounts this from **Admin → Config** (Site / Stripe / API limits / Rate limits). The same package ships a **first-run gate** that pops up when a deploy has empty required identity fields.

## Install

```bash
bun add @debate-ai/site-config
```

Peer dependencies: `react` and `react-dom` (18 or 19). The UI uses the host app’s Tailwind theme tokens (`bg-background`, `text-muted-foreground`, …).

## Concepts

| Origin | Where the value lives | On save |
| --- | --- | --- |
| `code` | A TypeScript export in the repo | Host fetches the file from GitHub, patches it with the helpers below, commits, optionally dispatches deploy |
| `env` | A Worker / Actions variable | Host applies it like Admin → Environment (Cloudflare settings + optional rebuild) |

The package **never talks to GitHub or Cloudflare itself**. The host owns credentials, the field registry (`id` → locator), and the save API. The UI only edits `id` + `value` pairs.

## First-run empty config gate

When required fields (typically site name, domain, support email) are empty, placeholder (`CHANGE ME`, `not set`), or unset secrets, `needsFirstRunSetup(parts)` is true.

```tsx
import { FirstRunConfigGate, needsFirstRunSetup } from "@debate-ai/site-config";

// After loading GET /api/admin/site-config:
{needsFirstRunSetup(report.parts) && (
  <FirstRunConfigGate
    parts={report.parts}
    canRebuild={Boolean(githubTokenSaved)}
    onSave={async (changes, rebuild) => {
      const res = await fetch("/api/admin/site-config", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ changes, rebuild }),
      });
      return res.json();
    }}
    onComplete={() => reload()}
  />
)}
```

The dialog cannot be dismissed until those required fields are saved. Use **Save and rebuild** when a GitHub token is configured so the deploy workflow picks up the new source values.

Forks / white-label deploys can leave `APP_NAME` (and friends) as `""` in source so the gate appears on first admin visit.

## Editable panel

```tsx
import { SiteConfigEditor } from "@debate-ai/site-config";

<SiteConfigEditor
  part={sitePart}
  canRebuild={canRebuild}
  onSave={(changes, rebuild) => postSiteConfig(changes, rebuild)}
/>
```

Each field is a shadcn-style `Input` with origin badge (`In git` / `Environment`) and the source path. Dirty fields are posted as `{ id, value }[]`.

## Source patching (server)

```ts
import {
  applyCodeChangesToSource,
  groupCodeChangesByFile,
  type CodeLocator,
} from "@debate-ai/site-config";

const locator: CodeLocator = {
  type: "ts-string-export",
  file: "packages/platform/debate-webview/src/lib/config/site.ts",
  name: "APP_NAME",
};

const byFile = groupCodeChangesByFile([{ locator, value: "Acme Debate" }]);
for (const [file, changes] of byFile) {
  const source = await fetchFileFromGit(file);
  const next = applyCodeChangesToSource(source, changes);
  await commitFile(file, next, "⚙️ chore(site): update APP_NAME from admin");
}
```

Supported locators:

- `ts-string-export` / `ts-number-export` — `export const NAME = …`
- `ts-array-field` — e.g. `PLANS` entry matched by `id`, then `paymentLink` / `amount`
- `ts-record-field` — e.g. `TIER_LIMITS["free"].llmRequestsPerDay` (`nullish-number` accepts `unlimited` / `null`)
- `ts-object-field` — e.g. `SUGGESTION_RATE_LIMIT.perHour`

## Host checklist

1. Build a `SiteConfigReport` whose items have stable `id`s and `required` on identity fields.
2. Keep a server-only map `id → CodeLocator | EnvLocator` (never trust client-supplied paths).
3. On `POST`: patch + commit code files; apply env changes via your existing Cloudflare path; optionally `workflow_dispatch` the deploy workflow (same as Environment → Apply and rebuild).
4. Grant the GitHub token **Contents · Read and write** in addition to Actions / Variables.

## Debate AI wiring

- UI: `packages/platform/debate-webview` Admin → Config tabs use `SiteConfigEditor` and mount `FirstRunConfigGate`.
- API: `GET`/`POST` `/api/admin/site-config` in `apps/debate-web`.
- Locators and save orchestration: `apps/debate-web/lib/admin/site-config.ts` (+ `site-config-save.ts`).

## Tests

```bash
bunx vitest run --project @debate-ai/site-config
# or from this package:
bun run test
```
