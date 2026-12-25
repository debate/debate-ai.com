"use client";

import { useEffect, useId } from "react";
import { X } from "lucide-react";
import { buttonVariants } from "./primitives";
import { BallotPage } from "./pages/BallotPage";

/** Ballot submission in a modal, opened from the Ballot button on a tournament page. */
export function TournamentBallotDialog({
  open,
  tournId,
  name,
  events,
  onClose,
}: {
  open: boolean;
  tournId: number;
  name?: string;
  events?: readonly string[];
  onClose: () => void;
}) {
  const titleId = useId();
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative my-4 w-full max-w-3xl rounded-xl border bg-background p-4 shadow-lg"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 id={titleId} className="text-lg font-semibold">
            Ballot
          </h2>
          <button type="button" className={buttonVariants({ variant: "ghost", size: "sm" })} onClick={onClose} aria-label="Close ballot">
            <X aria-hidden />
          </button>
        </div>
        <BallotPage tournId={tournId} name={name} events={events} embedded />
      </div>
    </div>
  );
}
