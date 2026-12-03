"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "../../../ui/primitives/button";
import { Input } from "../../../ui/primitives/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../../ui/primitives/card";

interface AdminTournamentRegistration {
  id: string;
  tournId: number;
  tournName: string;
  tournSource: string;
  userId: string;
  email: string;
  name: string;
  school: string;
  note: string;
  userName: string | null;
  createdAt: string;
}

/**
 * Site-side tournament registrations (`GET /api/admin/tournament-registrations`),
 * newest first, with filter and delete.
 */
export function TournamentRegistrationsPanel() {
  const [rows, setRows] = useState<AdminTournamentRegistration[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [query, setQuery] = useState("");
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetch("/api/admin/tournament-registrations", { credentials: "include" });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Could not load registrations");
      setRows(data.registrations);
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const remove = useCallback(async (id: string) => {
    setDeletingId(id);
    try {
      const res = await fetch(`/api/admin/tournament-registrations?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
        credentials: "include",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Could not delete");
      setRows((current) => (current ?? []).filter((row) => row.id !== id));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setDeletingId(null);
    }
  }, []);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows ?? [];
    return (rows ?? []).filter((row) =>
      [row.email, row.name, row.tournName, String(row.tournId), row.school, row.note, row.userName ?? "", row.tournSource].some((field) =>
        field.toLowerCase().includes(q),
      ),
    );
  }, [rows, query]);

  return (
    <Card id="tournament-registrations">
      <CardHeader>
        <CardTitle>Tournament registrations</CardTitle>
        <CardDescription>
          Interest sign-ups from the Register button on tournament listings and detail pages (Debate AI database, not
          Tabroom entry). Newest first.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <Input
            aria-label="Filter registrations"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Filter by tournament, email, school…"
            className="h-8 min-w-0 flex-1 sm:max-w-sm"
          />
          <span className="text-muted-foreground">{rows ? `${visible.length} of ${rows.length}` : ""}</span>
          <Button size="sm" variant="outline" onClick={load} disabled={isLoading}>
            {isLoading ? "Loading…" : "Refresh"}
          </Button>
        </div>

        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
        {rows === null && !error && <p className="text-muted-foreground">Loading…</p>}
        {rows !== null && visible.length === 0 && (
          <p className="text-muted-foreground">{rows.length === 0 ? "No registrations yet." : "Nothing matches that filter."}</p>
        )}

        {visible.length > 0 && (
          <ul className="divide-y rounded-lg border">
            {visible.map((row) => (
              <li key={row.id} className="space-y-2 p-3" data-registration-id={row.id}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-col">
                    <span className="truncate font-medium">
                      {row.tournName || `Tournament ${row.tournId}`}{" "}
                      <span className="text-muted-foreground font-normal">#{row.tournId}</span>
                    </span>
                    <a href={`mailto:${row.email}`} className="truncate hover:underline">
                      {row.name || row.userName || row.email}
                    </a>
                    <span className="text-muted-foreground truncate text-xs">
                      {row.email}
                      {row.school ? ` · ${row.school}` : ""}
                      {" · "}
                      {row.tournSource}
                      {" · "}
                      {new Date(row.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <Button size="sm" variant="outline" onClick={() => remove(row.id)} disabled={deletingId === row.id}>
                    {deletingId === row.id ? "Deleting…" : "Delete"}
                  </Button>
                </div>
                {row.note ? <p className="whitespace-pre-wrap break-words">{row.note}</p> : null}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
