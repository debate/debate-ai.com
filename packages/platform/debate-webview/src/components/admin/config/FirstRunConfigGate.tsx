"use client";

import { useEffect, useMemo, useState } from "react";
import { missingRequiredItems, needsFirstRunSetup } from "../../../lib/site-config/empty";
import type { SiteConfigChange, SiteConfigPart, SiteConfigSaveResult } from "../../../lib/site-config/types";
import { Button } from "../../../ui/primitives/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "../../../ui/primitives/dialog";
import { Input } from "../../../ui/primitives/input";
import { Label } from "../../../ui/primitives/label";

export interface FirstRunConfigGateProps {
  /** Full config report parts (or just the ones with required fields). */
  parts: SiteConfigPart[];
  /** When omitted, derived from required empty fields. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  onSave: (changes: SiteConfigChange[], rebuild: boolean) => Promise<SiteConfigSaveResult>;
  canRebuild?: boolean;
  /** Called after a successful save that clears the required gaps. */
  onComplete?: () => void;
}

/**
 * Modal that blocks first when a site is deployed with empty required site
 * config (typically name / domain / support email). Dismiss is disabled until
 * those fields are filled and saved.
 */
export function FirstRunConfigGate({
  parts,
  open: openProp,
  onOpenChange,
  onSave,
  canRebuild = true,
  onComplete,
}: FirstRunConfigGateProps) {
  const missing = useMemo(() => missingRequiredItems(parts), [parts]);
  const shouldOpen = needsFirstRunSetup(parts);
  const open = openProp ?? shouldOpen;

  const [drafts, setDrafts] = useState<Record<string, string>>(() =>
    Object.fromEntries(missing.map((item) => [item.id, item.editValue])),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setDrafts(Object.fromEntries(missing.map((item) => [item.id, item.editValue])));
    setError(null);
  }, [missing]);

  const allFilled = missing.every((item) => (drafts[item.id] ?? "").trim() !== "");

  const submit = async (rebuild: boolean) => {
    if (!allFilled) return;
    setBusy(true);
    setError(null);
    try {
      const changes: SiteConfigChange[] = missing.map((item) => ({ id: item.id, value: (drafts[item.id] ?? "").trim() }));
      const result = await onSave(changes, rebuild);
      if (result.error) throw new Error(result.error);
      onOpenChange?.(false);
      onComplete?.();
    } catch (err) {
      setError((err as Error).message || "Could not save site config.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        // Refuse dismiss while required fields are still empty.
        if (!next && shouldOpen) return;
        onOpenChange?.(next);
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="sm:max-w-xl"
        onPointerDownOutside={(e) => {
          if (shouldOpen) e.preventDefault();
        }}
        onEscapeKeyDown={(e) => {
          if (shouldOpen) e.preventDefault();
        }}
      >
        <DialogHeader>
          <DialogTitle>Set up this site</DialogTitle>
          <DialogDescription>
            This deploy has no site identity yet. Fill in the required name and domain values — they are
            written into the repo&apos;s config sources and redeployed the same way as Environment variables.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 py-2">
          {error && (
            <p className="text-destructive text-sm" role="alert">
              {error}
            </p>
          )}
          {missing.map((item) => {
            const inputId = `first-run-${item.id}`;
            return (
              <div key={item.id} className="grid gap-2">
                <Label htmlFor={inputId}>{item.label}</Label>
                <Input
                  id={inputId}
                  type={item.input === "email" ? "email" : item.input === "url" ? "url" : "text"}
                  value={drafts[item.id] ?? ""}
                  autoComplete="off"
                  onChange={(e) => setDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))}
                />
                <p className="text-muted-foreground text-xs">
                  <code className="break-all">{item.source}</code>
                </p>
              </div>
            );
          })}
          {missing.length === 0 && <p className="text-muted-foreground text-sm">Required site config is already set.</p>}
        </div>
        <DialogFooter>
          <Button disabled={!allFilled || busy} onClick={() => void submit(false)}>
            {busy ? "Saving…" : "Save"}
          </Button>
          <Button variant="secondary" disabled={!allFilled || busy || !canRebuild} onClick={() => void submit(true)}>
            Save and rebuild
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
