"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "../../../ui/primitives/button";
import { Input } from "../../../ui/primitives/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../../ui/primitives/card";

export interface SynergySlayerMdxSummary {
  slug: string;
  title: string;
  description: string;
  updatedAt: string;
}

export interface SynergySlayerMdxPage extends SynergySlayerMdxSummary {
  content: string;
}

/**
 * Admin CRUD for Synergy Slayer journal MDX stored in D1
 * (`/api/admin/synergy-slayer-mdx`). Seed loads the bundled snapshot of the
 * paper pages; edits update the live SQL rows the journal compiles at request
 * time with `@fumadocs/mdx-remote`.
 */
export function SynergySlayerMdxPanel() {
  const [pages, setPages] = useState<SynergySlayerMdxSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [query, setQuery] = useState("");
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const [draft, setDraft] = useState<SynergySlayerMdxPage | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetch("/api/admin/synergy-slayer-mdx", { credentials: "include" });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Could not load Synergy MDX");
      setPages(data.pages);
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

  const open = useCallback(async (slug: string) => {
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/admin/synergy-slayer-mdx?slug=${encodeURIComponent(slug)}`, {
        credentials: "include",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Could not load page");
      setSelectedSlug(slug);
      setDraft(data.page);
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }, []);

  const save = useCallback(async () => {
    if (!draft) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/synergy-slayer-mdx", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(draft),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Could not save");
      setDraft(data.page);
      setNotice("Saved.");
      await load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }, [draft, load]);

  const remove = useCallback(async () => {
    if (!selectedSlug) return;
    if (!window.confirm(`Delete ${selectedSlug}?`)) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/synergy-slayer-mdx?slug=${encodeURIComponent(selectedSlug)}`, {
        method: "DELETE",
        credentials: "include",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Could not delete");
      setSelectedSlug(null);
      setDraft(null);
      setNotice("Deleted.");
      await load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }, [selectedSlug, load]);

  const seed = useCallback(async () => {
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/synergy-slayer-mdx", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "seed" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Could not seed");
      setNotice(`Seeded ${data.upserted ?? 0} pages from the bundled snapshot.`);
      await load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }, [load]);

  const createNew = useCallback(() => {
    setSelectedSlug(null);
    setDraft({
      slug: "critiques/new-page",
      title: "",
      description: "",
      content: "---\ntitle: \"\"\ndescription: \"\"\n---\n\n",
      updatedAt: new Date().toISOString(),
    });
    setNotice(null);
  }, []);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return pages ?? [];
    return (pages ?? []).filter((row) =>
      [row.slug, row.title, row.description].some((field) => field.toLowerCase().includes(q)),
    );
  }, [pages, query]);

  return (
    <Card id="synergy-mdx">
      <CardHeader>
        <CardTitle>Synergy MDX</CardTitle>
        <CardDescription>
          Synergy Slayer journal pages stored in SQL and compiled at request time. Seed loads the
          bundled paper snapshot; edits go live on the next journal page view.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <Input
            aria-label="Filter pages"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Filter by slug or title"
            className="h-8 min-w-0 flex-1 sm:max-w-xs"
          />
          <Button size="sm" variant="outline" onClick={load} disabled={isLoading || busy}>
            {isLoading ? "Loading…" : "Refresh"}
          </Button>
          <Button size="sm" variant="outline" onClick={seed} disabled={busy}>
            Seed from bundle
          </Button>
          <Button size="sm" onClick={createNew} disabled={busy}>
            New page
          </Button>
        </div>

        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
        {notice && <p className="text-muted-foreground">{notice}</p>}
        {pages === null && !error && <p className="text-muted-foreground">Loading…</p>}

        <div className="grid gap-4 lg:grid-cols-2">
          <ul className="max-h-[28rem] divide-y overflow-y-auto rounded-lg border">
            {visible.map((row) => (
              <li key={row.slug}>
                <button
                  type="button"
                  className={`block w-full px-3 py-2 text-left hover:bg-muted/50 ${
                    selectedSlug === row.slug ? "bg-muted" : ""
                  }`}
                  onClick={() => open(row.slug)}
                  disabled={busy}
                >
                  <div className="font-medium">{row.title || row.slug}</div>
                  <div className="text-xs text-muted-foreground">{row.slug}</div>
                </button>
              </li>
            ))}
            {pages !== null && visible.length === 0 && (
              <li className="px-3 py-4 text-muted-foreground">
                {pages.length === 0 ? "No pages yet — run Seed from bundle." : "Nothing matches that filter."}
              </li>
            )}
          </ul>

          {draft ? (
            <div className="space-y-3">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-muted-foreground">Slug</span>
                <Input
                  value={draft.slug}
                  onChange={(event) => setDraft({ ...draft, slug: event.target.value })}
                  disabled={busy}
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-muted-foreground">Title</span>
                <Input
                  value={draft.title}
                  onChange={(event) => setDraft({ ...draft, title: event.target.value })}
                  disabled={busy}
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-muted-foreground">Description</span>
                <Input
                  value={draft.description}
                  onChange={(event) => setDraft({ ...draft, description: event.target.value })}
                  disabled={busy}
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-muted-foreground">MDX content</span>
                <textarea
                  value={draft.content}
                  onChange={(event) => setDraft({ ...draft, content: event.target.value })}
                  disabled={busy}
                  rows={18}
                  className="w-full rounded-md border bg-background px-3 py-2 font-mono text-xs"
                />
              </label>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" onClick={save} disabled={busy}>
                  Save
                </Button>
                {selectedSlug && (
                  <Button size="sm" variant="destructive" onClick={remove} disabled={busy}>
                    Delete
                  </Button>
                )}
              </div>
            </div>
          ) : (
            <p className="text-muted-foreground">Select a page to edit, or create a new one.</p>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
