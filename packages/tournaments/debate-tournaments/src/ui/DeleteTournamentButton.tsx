"use client";

/**
 * Confirms, then deletes a tournament the signed-in user created (or that
 * admin rules let them run). The API enforces the same check.
 */

import { useState } from "react";
import { Trash2 } from "lucide-react";
import { DEMO_TOURN_ID } from "../host/demo-account";
import { Button } from "./primitives";
import { useTournaments } from "./shared";

export function confirmDeleteTournament(name: string): boolean {
  if (typeof window === "undefined") return false;
  return window.confirm(`Delete ${name}? Its entries, schedule and results are removed. This cannot be undone.`);
}

export function DeleteTournamentButton({
  tournId,
  name,
  onDeleted,
  size = "sm",
}: {
  tournId: number;
  name: string;
  onDeleted: () => void | Promise<void>;
  size?: "sm" | "default";
}) {
  const { client } = useTournaments();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (tournId === DEMO_TOURN_ID) return null;

  const onClick = async () => {
    if (!confirmDeleteTournament(name)) return;
    setBusy(true);
    setError(null);
    try {
      await client.deleteTournament(tournId);
      await onDeleted();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not delete that tournament.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <span className="inline-flex flex-col items-end gap-1">
      <Button
        variant="destructive"
        className={size === "sm" ? "h-8 gap-1.5 rounded-md px-3" : undefined}
        disabled={busy}
        aria-label={`Delete ${name}`}
        onClick={(event) => {
          event.stopPropagation();
          void onClick();
        }}
      >
        <Trash2 aria-hidden />
        {busy ? "Deleting…" : "Delete"}
      </Button>
      {error ? (
        <span role="alert" className="max-w-[16rem] text-xs text-destructive">
          {error}
        </span>
      ) : null}
    </span>
  );
}
