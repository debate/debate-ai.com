"use client";

import { useEffect, useMemo, useState } from "react";
import type { SiteConfigChange, SiteConfigPart, SiteConfigSaveResult } from "../../../lib/site-config/types";
import { Badge } from "../../../ui/primitives/badge";
import { Button } from "../../../ui/primitives/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "../../../ui/primitives/card";
import { Input } from "../../../ui/primitives/input";
import { Label } from "../../../ui/primitives/label";

const PART_TITLES: Record<SiteConfigPart["key"], string> = {
  site: "Site name and domain",
  stripe: "Stripe links",
  "api-limits": "API limits",
  "rate-limits": "Rate limits",
};

const ORIGIN_LABELS = {
  code: "In git",
  env: "Environment",
} as const;

export interface SiteConfigEditorProps {
  part: SiteConfigPart;
  /** Persist dirty fields; host commits source / applies env and may rebuild. */
  onSave: (changes: SiteConfigChange[], rebuild: boolean) => Promise<SiteConfigSaveResult>;
  /** When false, hide the rebuild button (no GitHub token yet). */
  canRebuild?: boolean;
  title?: string;
  className?: string;
  id?: string;
}

/**
 * Editable slice of site / git-backed config. Each field is a shadcn Input;
 * Save commits code values into their source files (via the host) and Apply
 * and rebuild also dispatches the deploy workflow.
 */
export function SiteConfigEditor({
  part,
  onSave,
  canRebuild = true,
  title,
  className,
  id,
}: SiteConfigEditorProps) {
  const items = useMemo(() => part.groups.flatMap((group) => group.items), [part]);
  const [drafts, setDrafts] = useState<Record<string, string>>(() => Object.fromEntries(items.map((item) => [item.id, item.editValue])));
  const [busy, setBusy] = useState<"save" | "rebuild" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    setDrafts(Object.fromEntries(items.map((item) => [item.id, item.editValue])));
    setError(null);
    setMessage(null);
  }, [items]);

  const dirty = items.filter((item) => {
    const next = drafts[item.id] ?? "";
    if (item.secret) return next.trim() !== "";
    return next !== item.editValue;
  });

  const save = async (rebuild: boolean) => {
    if (dirty.length === 0) return;
    setBusy(rebuild ? "rebuild" : "save");
    setError(null);
    setMessage(null);
    try {
      const changes: SiteConfigChange[] = dirty.map((item) => ({ id: item.id, value: drafts[item.id] ?? "" }));
      const result = await onSave(changes, rebuild);
      if (result.error) throw new Error(result.error);
      const bits = [
        result.applied ? `Updated ${result.applied} value${result.applied === 1 ? "" : "s"}` : null,
        result.files?.length ? `files: ${result.files.join(", ")}` : null,
        result.env?.length ? `env: ${result.env.join(", ")}` : null,
        result.rebuild?.run?.url ? `rebuild queued` : result.rebuild?.error ? `rebuild failed: ${result.rebuild.error}` : rebuild ? "rebuild dispatched" : null,
      ].filter(Boolean);
      setMessage(bits.join(" · ") || "Saved.");
    } catch (err) {
      setError((err as Error).message || "Could not save.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card id={id ?? `config-${part.key}`} className={className}>
      <CardHeader>
        <CardTitle>{title ?? PART_TITLES[part.key]}</CardTitle>
        <CardDescription>
          {part.description} Edit a value and save to overwrite it in the named source file or environment
          variable, then redeploy from GitHub the same way as Config → Environment.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6 text-sm">
        {error && (
          <p className="text-destructive" role="alert">
            {error}
          </p>
        )}
        {message && <p className="text-muted-foreground">{message}</p>}
        {part.groups.map((group) => (
          <section key={group.title} aria-labelledby={`config-${part.key}-${group.title}`}>
            <h3 id={`config-${part.key}-${group.title}`} className="mb-3 font-medium">
              {group.title}
            </h3>
            <ul className="divide-y rounded-md border">
              {group.items.map((item) => {
                const inputId = `site-config-${item.id}`;
                const inputType =
                  item.input === "secret" ? "password" : item.input === "number" ? "text" : item.input === "email" ? "email" : item.input === "url" ? "url" : "text";
                return (
                  <li key={item.id} className="grid gap-2 px-3 py-3 sm:grid-cols-[14rem_1fr]">
                    <div className="space-y-1">
                      <Label htmlFor={inputId}>{item.label}</Label>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        <Badge variant="outline">{ORIGIN_LABELS[item.origin]}</Badge>
                      </div>
                    </div>
                    <div className="min-w-0 space-y-1">
                      <Input
                        id={inputId}
                        type={inputType}
                        value={drafts[item.id] ?? ""}
                        placeholder={
                          item.secret
                            ? item.secretSet
                              ? "Leave blank to keep the current secret"
                              : "Enter secret value"
                            : item.nullLabel
                              ? `Number, or ${item.nullLabel}`
                              : undefined
                        }
                        autoComplete="off"
                        onChange={(e) => setDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))}
                      />
                      <p className="text-xs text-muted-foreground">
                        Source: <code className="break-all">{item.source}</code>
                        {item.secret && item.secretSet ? " · currently set" : null}
                      </p>
                      {item.note && <p className="text-xs text-muted-foreground">{item.note}</p>}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </CardContent>
      <CardFooter className="flex flex-wrap gap-2">
        <Button disabled={dirty.length === 0 || busy !== null} onClick={() => void save(false)}>
          {busy === "save" ? "Saving…" : "Save"}
        </Button>
        <Button
          variant="secondary"
          disabled={dirty.length === 0 || busy !== null || !canRebuild}
          title={canRebuild ? undefined : "Save the GitHub token under Config → Environment to rebuild"}
          onClick={() => void save(true)}
        >
          {busy === "rebuild" ? "Saving and rebuilding…" : "Save and rebuild"}
        </Button>
        <p className="text-muted-foreground w-full text-xs">
          Save commits code values into their TypeScript sources (and applies environment variables on the
          Worker). Save and rebuild also syncs build-time variables and dispatches the Cloudflare deploy
          workflow.
        </p>
      </CardFooter>
    </Card>
  );
}
