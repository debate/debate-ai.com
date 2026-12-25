"use client";

import { useEffect, useId } from "react";
import { X } from "lucide-react";
import type { InviteEvent } from "./client";
import { Badge, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, buttonVariants } from "./primitives";
import { Empty } from "./shared";

/** Events, entries and fees, shown only inside the Pricing modal. */
export function TournamentEventsTable({ events }: { events: readonly InviteEvent[] }) {
  if (events.length === 0) return <Empty>No events posted yet.</Empty>;
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="px-4">Event</TableHead>
          <TableHead className="px-4">Type</TableHead>
          <TableHead className="px-4 text-right">Entries</TableHead>
          <TableHead className="px-4 text-right">Fee</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {events.map((event) => (
          <TableRow key={event.id}>
            <TableCell className="px-4">
              <span className="font-medium">{event.name}</span>{" "}
              <Badge variant="outline" className="ml-1">
                {event.abbr}
              </Badge>
            </TableCell>
            <TableCell className="px-4 capitalize">{event.type}</TableCell>
            <TableCell className="px-4 text-right tabular-nums">{event.metadata?.entryCount ?? "—"}</TableCell>
            <TableCell className="px-4 text-right tabular-nums">
              {event.fee != null ? `${event.settings?.currency ?? "$"}${event.fee}` : "—"}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

/** Pricing overlay opened from the Pricing button on a tournament page. */
export function TournamentPricingDialog({
  open,
  events,
  onClose,
}: {
  open: boolean;
  events: readonly InviteEvent[];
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
            Pricing
          </h2>
          <button type="button" className={buttonVariants({ variant: "ghost", size: "sm" })} onClick={onClose} aria-label="Close pricing">
            <X aria-hidden />
          </button>
        </div>
        <TournamentEventsTable events={events} />
      </div>
    </div>
  );
}
