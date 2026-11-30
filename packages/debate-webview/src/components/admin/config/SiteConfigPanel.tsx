"use client";

import { useEffect, useState } from "react";
import { Badge } from "../../../ui/primitives/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../../ui/primitives/card";

export type SiteConfigPartKey = "site" | "stripe" | "api-limits" | "rate-limits";

/** One value of `/api/admin/site-config` (apps/debate-web/lib/admin/site-config.ts). */
export interface SiteConfigItem {
  label: string;
  value: string;
  source: string;
  origin: "code" | "env";
  note?: string;
}

export interface SiteConfigGroup {
  title: string;
  items: SiteConfigItem[];
}

export interface SiteConfigPart {
  key: SiteConfigPartKey;
  description: string;
  groups: SiteConfigGroup[];
}

const PART_TITLES: Record<SiteConfigPartKey, string> = {
  site: "Site name and domain",
  stripe: "Stripe links",
  "api-limits": "API limits",
  "rate-limits": "Rate limits",
};

const ORIGIN_LABELS: Record<SiteConfigItem["origin"], string> = {
  code: "In code",
  env: "Environment",
};

/**
 * One read-only slice of the site configuration. Nothing on it can be edited:
 * every value names the file or environment variable it is read from, because
 * this repo keeps these settings in source (there is no config.json), so
 * changing one means editing that file, or Settings → Environment for the
 * variables.
 */
export function SiteConfigPanel({ part }: { part: SiteConfigPartKey }) {
  const [data, setData] = useState<SiteConfigPart | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/admin/site-config", { credentials: "include" });
        const body = await res.json();
        if (!res.ok) throw new Error(body?.error || "Could not load the site configuration");
        const found = (body.parts as SiteConfigPart[]).find((candidate) => candidate.key === part);
        if (!found) throw new Error("This part of the configuration is missing");
        if (!cancelled) {
          setData(found);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) setError((err as Error).message);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [part]);

  return (
    <Card id={`config-${part}`}>
      <CardHeader>
        <CardTitle>{PART_TITLES[part]}</CardTitle>
        <CardDescription>
          {data?.description ?? "Read-only."} Read-only: values come from the files named under each one, so a change is
          a code edit and a deploy, or Settings → Environment for environment variables.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6 text-sm">
        {error && <p className="text-destructive">{error}</p>}
        {!data && !error && <p className="text-muted-foreground">Loading…</p>}
        {data?.groups.map((group) => (
          <section key={group.title} aria-labelledby={`config-${part}-${group.title}`}>
            <h3 id={`config-${part}-${group.title}`} className="mb-2 font-medium">
              {group.title}
            </h3>
            <dl className="divide-y rounded-md border">
              {group.items.map((item) => (
                <div key={item.source + item.label} className="grid gap-1 px-3 py-2 sm:grid-cols-[14rem_1fr]">
                  <dt className="text-muted-foreground">{item.label}</dt>
                  <dd className="min-w-0 space-y-1">
                    <div className="break-all font-mono">{item.value}</div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      <Badge variant="outline">{ORIGIN_LABELS[item.origin]}</Badge>
                      <span>
                        Source: <code className="break-all">{item.source}</code>
                      </span>
                    </div>
                    {item.note && <p className="text-xs text-muted-foreground">{item.note}</p>}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </CardContent>
    </Card>
  );
}
