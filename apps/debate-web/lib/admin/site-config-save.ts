/**
 * @fileoverview Persist Admin → Config edits: rewrite TypeScript sources on
 * the configured GitHub branch, apply environment variables on the Worker, and
 * optionally dispatch the same deploy workflow as Environment → rebuild.
 */

import {
  applyCodeChangesToSource,
  groupCodeChangesByFile,
  type CodeLocator,
  type SiteConfigChange,
  type SiteConfigSaveResult,
} from "@debate-ai/webview/lib/site-config/index";
import type { Change } from "@/lib/env-manager/cloudflare";
import { applyVarChanges, getScriptSettings } from "@/lib/env-manager/cloudflare";
import { startRebuild } from "@/lib/env-manager/deploy";
import { commitRepoFile, fetchRepoFile, type GithubCredentials } from "@/lib/env-manager/github";
import type { CloudflareCredentials } from "@/lib/env-manager/cloudflare";
import { recordAudit } from "@/lib/env-manager/store";
import type { Database } from "@/lib/emails/tables";
import { isCodeLocator, isEnvLocator, locatorFor } from "./site-config-fields";

const MAX_CHANGES = 50;

export function validateSiteConfigChanges(raw: unknown): { changes: SiteConfigChange[] } | { error: string } {
  if (!Array.isArray(raw) || raw.length === 0) return { error: "Stage at least one change." };
  if (raw.length > MAX_CHANGES) return { error: `At most ${MAX_CHANGES} changes at a time.` };
  const seen = new Set<string>();
  const changes: SiteConfigChange[] = [];
  for (const item of raw as Array<Record<string, unknown>>) {
    const id = typeof item?.id === "string" ? item.id : "";
    if (!id || !locatorFor(id)) return { error: `"${String(id).slice(0, 60)}" is not an editable site-config field.` };
    if (seen.has(id)) return { error: `${id} is staged twice.` };
    seen.add(id);
    if (typeof item.value !== "string") return { error: `${id}: value must be text.` };
    const locator = locatorFor(id)!;
    if (isEnvLocator(locator) && locator.kind === "secret_text" && item.value === "") {
      return { error: `${id}: enter a new secret value, or omit this field to leave it unchanged.` };
    }
    changes.push({ id, value: item.value });
  }
  return { changes };
}

export interface SaveSiteConfigInput {
  db: Database;
  actor: string | null;
  changes: SiteConfigChange[];
  rebuild: boolean;
  cf: CloudflareCredentials | null;
  gh: GithubCredentials | null;
}

/**
 * Applies code + env changes. Code edits require GitHub credentials; env edits
 * require Cloudflare. Rebuild requires GitHub and dispatches the deploy workflow.
 */
export async function saveSiteConfig(input: SaveSiteConfigInput): Promise<SiteConfigSaveResult> {
  const { db, actor, changes, rebuild, cf, gh } = input;
  const codeChanges: Array<{ id: string; locator: CodeLocator; value: string }> = [];
  const envChanges: Change[] = [];

  for (const change of changes) {
    const locator = locatorFor(change.id)!;
    if (isCodeLocator(locator)) {
      codeChanges.push({ id: change.id, locator, value: change.value });
    } else if (isEnvLocator(locator)) {
      envChanges.push({ op: "set", name: locator.name, kind: locator.kind, value: change.value });
    }
  }

  if (codeChanges.length && !gh) {
    return { applied: 0, error: "Save the GitHub token under Config → Environment to edit values that live in source." };
  }
  if (envChanges.length && !cf) {
    return { applied: 0, error: "Save the Cloudflare API token and account ID first to edit environment variables." };
  }
  if (rebuild && !gh) {
    return { applied: 0, error: "Save the GitHub token first to rebuild." };
  }

  const files: string[] = [];
  if (codeChanges.length && gh) {
    const byFile = groupCodeChangesByFile(codeChanges.map(({ locator, value }) => ({ locator, value })));
    for (const [file, fileChanges] of byFile) {
      const { content, sha } = await fetchRepoFile(gh, file);
      const next = applyCodeChangesToSource(content, fileChanges);
      if (next === content) continue;
      const names = codeChanges.filter((c) => c.locator.file === file).map((c) => c.id);
      const message = `⚙️ chore(site-config): update ${names.join(", ")} from admin`;
      await commitRepoFile(gh, file, next, message, sha);
      files.push(file);
      await recordAudit(db, { actor, action: "site-config-commit", names, detail: file });
    }
  }

  const envNames: string[] = [];
  if (envChanges.length && cf) {
    await getScriptSettings(cf);
    await applyVarChanges(cf, envChanges);
    envNames.push(...envChanges.map((c) => c.name));
    await recordAudit(db, {
      actor,
      action: "site-config-env",
      names: envChanges.map((c) => (c.op === "set" && c.kind === "secret_text" ? `${c.name} (secret)` : c.name)),
    });
  }

  const applied = files.length + envNames.length > 0 ? changes.length : 0;
  let rebuildResult: SiteConfigSaveResult["rebuild"] = null;
  if (rebuild && gh) {
    const result = await startRebuild(db, gh, actor, envChanges);
    rebuildResult = {
      run: result.run ? { id: result.run.id, url: result.run.url, status: result.run.status } : null,
      dispatchedAt: result.dispatchedAt,
      ...(result.error ? { error: result.error } : {}),
    };
  }

  return { applied: changes.length, files, env: envNames, rebuild: rebuildResult };
}
