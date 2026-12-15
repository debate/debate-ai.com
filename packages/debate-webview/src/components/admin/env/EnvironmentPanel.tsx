"use client";

import { useEffect, useState } from "react";
import { type EnvStatus, type RebuildResult, api } from "./api";
import { BuildSection } from "./BuildSection";
import { CredentialsSection } from "./CredentialsSection";
import { VariablesSection } from "./VariablesSection";

/**
 * Admin → Config → Environment: connect a Cloudflare API token and a GitHub token, edit
 * the Worker's variables and secrets with a reviewed diff, and rebuild so the
 * change ships (`/api/admin/env/*`). Tokens and secret values never come back
 * from the server.
 */
export function EnvironmentPanel() {
  const [status, setStatus] = useState<EnvStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rebuild, setRebuild] = useState<RebuildResult | null>(null);

  useEffect(() => {
    let cancelled = false;
    api<{ status: EnvStatus }>("/credentials")
      .then((res) => !cancelled && setStatus(res.status))
      .catch((caught: Error) => !cancelled && setError(caught.message));
    return () => {
      cancelled = true;
    };
  }, []);

  if (error) return <p className="text-destructive text-sm">{error}</p>;
  if (!status) return <p className="text-muted-foreground text-sm">Loading…</p>;

  return (
    <>
      <CredentialsSection status={status} onStatus={setStatus} />
      <VariablesSection
        enabled={status.cloudflare.set && Boolean(status.cloudflare.accountId)}
        canRebuild={status.github.set}
        onRebuild={setRebuild}
      />
      <BuildSection canRebuild={status.github.set} result={rebuild} onResult={setRebuild} />
    </>
  );
}
