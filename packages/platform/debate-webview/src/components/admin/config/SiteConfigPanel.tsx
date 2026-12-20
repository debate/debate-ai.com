"use client";

import { useCallback, useEffect, useState } from "react";
import type {
  SiteConfigChange,
  SiteConfigPart,
  SiteConfigPartKey,
  SiteConfigReport,
  SiteConfigSaveResult,
} from "../../../lib/site-config";
import { SiteConfigEditor } from "./SiteConfigEditor";

export type { SiteConfigPartKey };

async function postSiteConfig(changes: SiteConfigChange[], rebuild: boolean): Promise<SiteConfigSaveResult> {
  const res = await fetch("/api/admin/site-config", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ changes, rebuild }),
  });
  const body = (await res.json().catch(() => null)) as SiteConfigSaveResult & { error?: string };
  if (!res.ok) return { applied: 0, error: body?.error || `Save failed (${res.status})` };
  return body;
}

async function loadGithubReady(): Promise<boolean> {
  try {
    const res = await fetch("/api/admin/env/credentials", { credentials: "include" });
    if (!res.ok) return false;
    const body = (await res.json()) as { status?: { github?: { set?: boolean } } };
    return Boolean(body.status?.github?.set);
  } catch {
    return false;
  }
}

/**
 * Editable slice of the site configuration (Admin → Config). Values live in
 * TypeScript sources or environment variables; save commits / applies them and
 * can redeploy via the same GitHub workflow as Environment.
 */
export function SiteConfigPanel({ part }: { part: SiteConfigPartKey }) {
  const [data, setData] = useState<SiteConfigPart | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [canRebuild, setCanRebuild] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [res, githubReady] = await Promise.all([
          fetch("/api/admin/site-config", { credentials: "include" }),
          loadGithubReady(),
        ]);
        const body = (await res.json()) as SiteConfigReport & { error?: string };
        if (!res.ok) throw new Error(body?.error || "Could not load the site configuration");
        const found = body.parts.find((candidate) => candidate.key === part);
        if (!found) throw new Error("This part of the configuration is missing");
        if (!cancelled) {
          setData(found);
          setCanRebuild(githubReady);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) setError((err as Error).message);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [part, reloadToken]);

  const onSave = useCallback(async (changes: SiteConfigChange[], rebuild: boolean) => {
    const result = await postSiteConfig(changes, rebuild);
    if (!result.error) setReloadToken((n) => n + 1);
    return result;
  }, []);

  if (error) {
    return (
      <div id={`config-${part}`} className="text-destructive text-sm">
        {error}
      </div>
    );
  }
  if (!data) {
    return (
      <div id={`config-${part}`} className="text-muted-foreground text-sm">
        Loading…
      </div>
    );
  }

  return <SiteConfigEditor part={data} canRebuild={canRebuild} onSave={onSave} />;
}

export { postSiteConfig, loadGithubReady };
