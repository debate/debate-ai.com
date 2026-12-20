"use client";

import { useCallback, useEffect, useState } from "react";
import type { SiteConfigChange, SiteConfigReport } from "../../../lib/site-config";
import { FirstRunConfigGate } from "./FirstRunConfigGate";
import { loadGithubReady, postSiteConfig } from "./SiteConfigPanel";

/**
 * Loads `/api/admin/site-config` and, when required identity fields are empty,
 * opens the package first-run dialog so a fresh deploy cannot skip naming the site.
 */
export function FirstRunSiteConfigGate() {
  const [report, setReport] = useState<SiteConfigReport | null>(null);
  const [canRebuild, setCanRebuild] = useState(false);

  const reload = useCallback(async () => {
    try {
      const [res, githubReady] = await Promise.all([
        fetch("/api/admin/site-config", { credentials: "include" }),
        loadGithubReady(),
      ]);
      if (!res.ok) return;
      const body = (await res.json()) as SiteConfigReport;
      setReport(body);
      setCanRebuild(githubReady);
    } catch {
      // Gate is best-effort; a failed load must not block the rest of admin.
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const onSave = useCallback(
    async (changes: SiteConfigChange[], rebuild: boolean) => {
      const result = await postSiteConfig(changes, rebuild);
      if (!result.error) await reload();
      return result;
    },
    [reload],
  );

  if (!report?.needsSetup) return null;

  return <FirstRunConfigGate parts={report.parts} canRebuild={canRebuild} onSave={onSave} onComplete={() => void reload()} />;
}
