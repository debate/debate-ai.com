"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "../../../ui/primitives/button";
import { Input } from "../../../ui/primitives/input";
import { Badge } from "../../../ui/primitives/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../../ui/primitives/card";

type SuggestionStatus = "pending" | "approved" | "dismissed";

/** One row of `GET /api/admin/docs-edit-suggestions`. */
export interface DocsEditSuggestionRow {
  id: string;
  page: string;
  title: string;
  original: string;
  proposed: string;
  note: string;
  status: SuggestionStatus;
  userId: string | null;
  userName: string | null;
  createdAt: string;
  resolvedAt: string | null;
  resolvedBy: string | null;
}

type Filter = SuggestionStatus | "all";

const FILTERS: { key: Filter; label: string }[] = [
  { key: "pending", label: "Pending" },
  { key: "approved", label: "Approved" },
  { key: "dismissed", label: "Dismissed" },
  { key: "all", label: "All" },
];

const STATUS_BADGE: Record<SuggestionStatus, "default" | "secondary" | "outline"> = {
  pending: "default",
  approved: "secondary",
  dismissed: "outline",
};

/**
 * Page text readers suggested from the docs toolbar's Suggest edits mode
 * (`GET /api/admin/docs-edit-suggestions`): which page, original vs proposed,
 * optional note, who sent it, with approve / dismiss / reopen / delete.
 * Approving marks the text as accepted; applying it to MDX is a manual edit.
 */
export function DocsEditSuggestionsPanel() {
  const [rows, setRows] = useState<DocsEditSuggestionRow[] | null>(null);
  const [counts, setCounts] = useState<Record<SuggestionStatus, number> | null>(null);
  const [filter, setFilter] = useState<Filter>("pending");
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [query, setQuery] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setIsLoading(true);
    try {
      const params = filter === "all" ? "" : `?status=${filter}`;
      const res = await fetch(`/api/admin/docs-edit-suggestions${params}`, { credentials: "include" });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Could not load suggestions");
      setRows(data.suggestions);
      setCounts(data.counts);
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setIsLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    load();
  }, [load]);

  const resolve = useCallback(
    async (id: string, status: SuggestionStatus) => {
      setBusyId(id);
      try {
        const res = await fetch("/api/admin/docs-edit-suggestions", {
          method: "PATCH",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id, status }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data?.error || "Could not update the suggestion");
        await load();
      } catch (err) {
        setError((err as Error).message);
      } finally {
        setBusyId(null);
      }
    },
    [load],
  );

  const remove = useCallback(
    async (id: string) => {
      setBusyId(id);
      try {
        const res = await fetch(`/api/admin/docs-edit-suggestions?id=${encodeURIComponent(id)}`, {
          method: "DELETE",
          credentials: "include",
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data?.error || "Could not delete");
        await load();
      } catch (err) {
        setError((err as Error).message);
      } finally {
        setBusyId(null);
      }
    },
    [load],
  );

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows ?? [];
    return (rows ?? []).filter((row) =>
      [row.title, row.page, row.proposed, row.note, row.userName ?? ""].some((field) =>
        field.toLowerCase().includes(q),
      ),
    );
  }, [rows, query]);

  return (
    <Card id="docs-edits">
      <CardHeader>
        <CardTitle>Docs edits</CardTitle>
        <CardDescription>
          Page text readers suggested from the docs toolbar&apos;s Suggest edits button, newest first. Anyone can
          submit, signed in or not. Approving marks a suggestion accepted; updating the MDX source is still a content
          edit made by hand.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          {FILTERS.map(({ key, label }) => (
            <Button
              key={key}
              size="sm"
              variant={filter === key ? "default" : "outline"}
              onClick={() => setFilter(key)}
              aria-pressed={filter === key}
            >
              {label}
              {key !== "all" && counts ? ` (${counts[key]})` : ""}
            </Button>
          ))}
          <Input
            aria-label="Filter suggestions"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Filter by page or text"
            className="h-8 min-w-0 flex-1 sm:max-w-xs"
          />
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
          <p className="text-muted-foreground">
            {rows.length === 0 ? "No suggestions here yet." : "Nothing matches that filter."}
          </p>
        )}

        {visible.length > 0 && (
          <ul className="divide-y rounded-lg border">
            {visible.map((row) => {
              const open = expandedId === row.id;
              return (
                <li key={row.id} className="space-y-2 p-3" data-suggestion-id={row.id}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <a
                        href={row.page}
                        target="_blank"
                        rel="noreferrer"
                        className="font-medium break-words hover:underline"
                      >
                        {row.title || row.page}
                      </a>
                      <span className="text-muted-foreground text-xs break-all">{row.page}</span>
                      <span className="text-muted-foreground text-xs">
                        {new Date(row.createdAt).toLocaleString()} · from {row.userName || "an anonymous guest"}
                        {row.resolvedBy && row.resolvedAt
                          ? ` · ${row.status} by ${row.resolvedBy} ${new Date(row.resolvedAt).toLocaleString()}`
                          : ""}
                      </span>
                    </div>
                    <Badge variant={STATUS_BADGE[row.status]}>{row.status}</Badge>
                  </div>

                  {row.note ? (
                    <p className="text-muted-foreground text-xs">
                      <span className="font-medium text-foreground">Note:</span> {row.note}
                    </p>
                  ) : null}

                  <p className="bg-muted/40 max-h-48 overflow-y-auto rounded-md border p-2 break-words whitespace-pre-wrap">
                    {row.proposed}
                  </p>

                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setExpandedId(open ? null : row.id)}
                      aria-expanded={open}
                    >
                      {open ? "Hide original" : "Show original"}
                    </Button>
                    {row.status !== "approved" && (
                      <Button size="sm" onClick={() => resolve(row.id, "approved")} disabled={busyId === row.id}>
                        Approve
                      </Button>
                    )}
                    {row.status !== "dismissed" && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => resolve(row.id, "dismissed")}
                        disabled={busyId === row.id}
                      >
                        Dismiss
                      </Button>
                    )}
                    {row.status !== "pending" && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => resolve(row.id, "pending")}
                        disabled={busyId === row.id}
                      >
                        Reopen
                      </Button>
                    )}
                    <Button size="sm" variant="outline" onClick={() => remove(row.id)} disabled={busyId === row.id}>
                      Delete
                    </Button>
                  </div>

                  {open && (
                    <div className="space-y-1">
                      <p className="text-xs font-medium text-muted-foreground">Original</p>
                      <p className="bg-muted/20 max-h-48 overflow-y-auto rounded-md border p-2 break-words whitespace-pre-wrap">
                        {row.original}
                      </p>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
