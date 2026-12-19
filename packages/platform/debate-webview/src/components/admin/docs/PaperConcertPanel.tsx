"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "../../../ui/primitives/button";
import { Input } from "../../../ui/primitives/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../../ui/primitives/card";

const API = "/api/admin/paper-concert";

export interface PaperConcertDocStatus {
  id: string;
  title: string;
  url: string;
  paperSlug: string;
  lastTextHash: string | null;
  lastWordCount: number;
  lastCheckedAt: string | null;
  lastPublishedAt: string | null;
  lastStatus: string;
  lastError: string | null;
  changed: boolean;
}

/**
 * Admin concert that stores the Synergy Google Doc URLs, checks for updated
 * text, scrapes through QwkSearch, and publishes MDX sections plus RefDoc
 * references (`/api/admin/paper-concert`).
 */
export function PaperConcertPanel() {
  const [docs, setDocs] = useState<PaperConcertDocStatus[] | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const apply = useCallback((next: PaperConcertDocStatus[]) => {
    setDocs(next);
    setDrafts(Object.fromEntries(next.map((doc) => [doc.id, doc.url])));
  }, []);

  const load = useCallback(async () => {
    try {
      const res = await fetch(API, { credentials: "include" });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Could not load paper concert");
      apply(data.docs ?? []);
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    }
  }, [apply]);

  useEffect(() => {
    void load();
  }, [load]);

  const post = useCallback(
    async (body: Record<string, unknown>) => {
      setBusy(true);
      try {
        const res = await fetch(API, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data?.error || "Request failed");
        if (Array.isArray(data.docs)) apply(data.docs);
        setError(null);
        return data;
      } catch (err) {
        setError((err as Error).message);
        return null;
      } finally {
        setBusy(false);
      }
    },
    [apply],
  );

  return (
    <Card id="paper-concert">
      <CardHeader>
        <CardTitle>Paper concert</CardTitle>
        <CardDescription>
          Stores the two Synergy Google Doc URLs, checks for updated text, scrapes with QwkSearch,
          converts the papers into journal MDX sections, and keeps References on their own RefDoc page.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" onClick={() => void load()} disabled={busy}>
            Refresh
          </Button>
          <Button size="sm" variant="outline" onClick={() => void post({ action: "check" })} disabled={busy}>
            Check for updates
          </Button>
          <Button size="sm" onClick={() => void post({ action: "ingest" })} disabled={busy}>
            Publish updates
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => void post({ action: "ingest", force: true })}
            disabled={busy}
          >
            Republish all
          </Button>
        </div>

        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
        {docs === null && !error && <p className="text-muted-foreground">Loading…</p>}

        <ul className="space-y-4">
          {(docs ?? []).map((doc) => (
            <li key={doc.id} className="space-y-2 rounded-lg border p-3">
              <div className="font-medium">{doc.title}</div>
              <div className="text-xs text-muted-foreground">
                /journal/{doc.paperSlug} · {doc.lastStatus}
                {doc.lastWordCount ? ` · ${doc.lastWordCount.toLocaleString()} words` : ""}
                {doc.changed ? " · text updated" : ""}
              </div>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-muted-foreground">Google Doc URL</span>
                <Input
                  aria-label={`Google Doc URL for ${doc.title}`}
                  value={drafts[doc.id] ?? doc.url}
                  onChange={(event) => setDrafts((current) => ({ ...current, [doc.id]: event.target.value }))}
                  disabled={busy}
                />
              </label>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy || (drafts[doc.id] ?? doc.url) === doc.url}
                  onClick={() => void post({ action: "save-url", id: doc.id, url: drafts[doc.id] ?? doc.url })}
                >
                  Save URL
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => void post({ action: "check", paperId: doc.id })}
                >
                  Check this Doc
                </Button>
                <Button
                  size="sm"
                  disabled={busy}
                  onClick={() => void post({ action: "ingest", paperId: doc.id })}
                >
                  Publish this paper
                </Button>
              </div>
              {doc.lastError && (
                <p role="alert" className="text-destructive">
                  {doc.lastError}
                </p>
              )}
              {doc.lastCheckedAt && (
                <p className="text-xs text-muted-foreground">Last checked {doc.lastCheckedAt}</p>
              )}
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
