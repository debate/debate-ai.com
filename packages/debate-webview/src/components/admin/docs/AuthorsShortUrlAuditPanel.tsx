"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Button } from "../../../ui/primitives/button";
import { Input } from "../../../ui/primitives/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../../ui/primitives/card";

const API = "/api/admin/authors/short-url-audit";

type FilterKey = "short" | "books" | "with-url" | "no-url";

interface FindQuery {
  provider: string;
  label: string;
  url: string;
}

interface ShortUrlRow {
  id: string;
  collection: string;
  entryNumber: number;
  title: string;
  chicagoText: string;
  sourceKind: string;
  url: string;
  urlPresence: "has-url" | "no-url";
  isBook: boolean;
  isShortUrl: boolean;
  shortUrlProvider: string | null;
  findQueries: FindQuery[];
}

interface BookRow {
  id: string;
  title: string;
  url: string;
  urlPresence: "has-url" | "no-url";
  sourceKind: string;
  collection: string;
  entryNumber: number;
  findQueries: FindQuery[];
}

interface WithoutUrlRow {
  id: string;
  title: string;
  sourceKind: string;
  isBook: boolean;
  collection: string;
  entryNumber: number;
  chicagoText: string;
  findQueries: FindQuery[];
}

interface WithUrlRow {
  id: string;
  title: string;
  url: string;
  sourceKind: string;
  isBook: boolean;
  isShortUrl: boolean;
  shortUrlProvider: string | null;
  collection: string;
  entryNumber: number;
}

interface AuditStats {
  total: number;
  books: number;
  withUrl: number;
  withoutUrl: number;
  shortUrls: number;
  booksWithoutUrl: number;
  shortUrlByProvider: Record<string, number>;
}

interface AuditPayload {
  stats: AuditStats;
  shortUrls: ShortUrlRow[];
  books: BookRow[];
  withoutUrl: WithoutUrlRow[];
  withUrl: WithUrlRow[];
}

interface ValidateResult {
  url: string;
  status: "valid" | "invalid" | "error" | "unsafe";
  statusCode?: number;
  finalUrl?: string;
  provider: string | null;
  error?: string;
}

interface FindResult {
  citationId: string;
  status: "found" | "not_found" | "error" | "skipped";
  url?: string;
  via?: string;
  candidates?: { title: string; url: string; via: string }[];
  error?: string;
}

function matchesQuery(query: string, parts: Array<string | number | null | undefined>): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return parts.some((part) => String(part ?? "").toLowerCase().includes(q));
}

/**
 * Admin audit of extracted Synergy / journal References: short URLs (TinyURL,
 * Bitly, shorturl.ly, linx.ly…), validity checks, books vs has-URL vs no-URL,
 * and Open Library / Crossref lookups for missing links.
 */
export function AuthorsShortUrlAuditPanel() {
  const [audit, setAudit] = useState<AuditPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<FilterKey>("short");
  const [query, setQuery] = useState("");
  const [validateResults, setValidateResults] = useState<ValidateResult[] | null>(null);
  const [findResults, setFindResults] = useState<FindResult[] | null>(null);

  const load = useCallback(async () => {
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch(API, { credentials: "include" });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Could not load URL audit");
      setAudit(data);
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const validate = useCallback(async () => {
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch(API, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "validate" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || data?.details || "Validation failed");
      setValidateResults(data.results ?? []);
      setNotice(
        `Checked ${data.checked ?? 0} short URL${data.checked === 1 ? "" : "s"} — ` +
          `${data.valid ?? 0} valid, ${data.invalid ?? 0} invalid, ` +
          `${data.errors ?? 0} errors, ${data.unsafe ?? 0} unsafe.`,
      );
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }, []);

  const findMissing = useCallback(async () => {
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch(API, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "find", limit: 15 }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || data?.details || "Find failed");
      setFindResults(data.results ?? []);
      setNotice(
        `Looked up ${data.processed ?? 0} citation${data.processed === 1 ? "" : "s"} without URLs — ` +
          `${data.found ?? 0} found, ${data.notFound ?? 0} not found, ${data.errors ?? 0} errors.`,
      );
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }, []);

  const validateByUrl = useMemo(() => {
    const map = new Map<string, ValidateResult>();
    for (const result of validateResults ?? []) map.set(result.url, result);
    return map;
  }, [validateResults]);

  const findById = useMemo(() => {
    const map = new Map<string, FindResult>();
    for (const result of findResults ?? []) map.set(result.citationId, result);
    return map;
  }, [findResults]);

  const providerSummary = audit
    ? Object.entries(audit.stats.shortUrlByProvider)
        .filter(([, count]) => count > 0)
        .map(([name, count]) => `${name}: ${count}`)
        .join(" · ")
    : "";

  return (
    <Card id="authors-url-audit">
      <CardHeader>
        <CardTitle>Authors URL audit</CardTitle>
        <CardDescription>
          Extracted Synergy / journal References: list short URLs (TinyURL, Bitly, shorturl.ly, linx.ly…),
          check whether they still resolve, and classify books vs citations that already have a URL vs those
          that do not — then try Open Library / Crossref for missing ones. TinyURL free and paid personal
          links do not expire; free bulk links expire after 90 days; free accounts cannot edit or delete a
          destination after creation.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" onClick={() => void load()} disabled={busy}>
            {busy && !audit ? "Loading…" : "Refresh"}
          </Button>
          <Button size="sm" onClick={() => void validate()} disabled={busy || !audit?.shortUrls.length}>
            Validate short URLs
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => void findMissing()}
            disabled={busy || !audit?.withoutUrl.length}
          >
            Find missing URLs
          </Button>
          <Input
            aria-label="Filter audit rows"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Filter by title, URL, collection…"
            className="h-8 min-w-0 flex-1 sm:max-w-xs"
          />
        </div>

        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
        {notice && <p className="text-muted-foreground">{notice}</p>}

        {audit && (
          <dl className="grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
            <Stat label="Citations" value={audit.stats.total} />
            <Stat label="Short URLs" value={audit.stats.shortUrls} />
            <Stat label="Books" value={audit.stats.books} />
            <Stat label="Has URL" value={audit.stats.withUrl} />
            <Stat label="No URL" value={audit.stats.withoutUrl} />
            <Stat label="Books w/o URL" value={audit.stats.booksWithoutUrl} />
          </dl>
        )}
        {providerSummary && <p className="text-xs text-muted-foreground">Short hosts — {providerSummary}</p>}

        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Audit filter">
          {(
            [
              ["short", "Short URLs"],
              ["books", "Books"],
              ["with-url", "Has URL"],
              ["no-url", "No URL"],
            ] as const
          ).map(([key, label]) => (
            <Button
              key={key}
              size="sm"
              variant={filter === key ? "default" : "outline"}
              role="tab"
              aria-selected={filter === key}
              onClick={() => setFilter(key)}
              disabled={!audit}
            >
              {label}
            </Button>
          ))}
        </div>

        {!audit && !error && <p className="text-muted-foreground">Loading extracted authors…</p>}

        {audit && filter === "short" && (
          <AuditList empty="No short URLs in the authors snapshot.">
            {audit.shortUrls
              .filter((row) =>
                matchesQuery(query, [row.url, row.title, row.collection, row.shortUrlProvider, row.chicagoText]),
              )
              .map((row) => (
                <li key={row.id} className="space-y-1 px-3 py-2">
                  <div className="font-medium">{row.title || row.chicagoText.slice(0, 80)}</div>
                  <div className="text-xs text-muted-foreground">
                    {row.collection} #{row.entryNumber} · {row.sourceKind}
                    {row.isBook ? " · book" : ""} · {row.shortUrlProvider}
                  </div>
                  <a className="break-all text-xs underline" href={row.url} target="_blank" rel="noreferrer">
                    {row.url}
                  </a>
                  {validateByUrl.get(row.url) && <CheckLine result={validateByUrl.get(row.url)!} />}
                </li>
              ))}
          </AuditList>
        )}

        {audit && filter === "books" && (
          <AuditList empty="No books match that filter.">
            {audit.books
              .filter((row) => matchesQuery(query, [row.title, row.url, row.collection, row.urlPresence]))
              .map((row) => (
                <li key={row.id} className="space-y-1 px-3 py-2">
                  <div className="font-medium">{row.title || "(untitled book)"}</div>
                  <div className="text-xs text-muted-foreground">
                    {row.collection} #{row.entryNumber} · {row.urlPresence}
                  </div>
                  {row.url ? (
                    <a className="break-all text-xs underline" href={row.url} target="_blank" rel="noreferrer">
                      {row.url}
                    </a>
                  ) : (
                    <FindQueries queries={row.findQueries} found={findById.get(row.id)} />
                  )}
                </li>
              ))}
          </AuditList>
        )}

        {audit && filter === "with-url" && (
          <AuditList empty="No citations with URLs match that filter.">
            {audit.withUrl
              .filter((row) =>
                matchesQuery(query, [row.title, row.url, row.collection, row.shortUrlProvider, row.sourceKind]),
              )
              .map((row) => (
                <li key={row.id} className="space-y-1 px-3 py-2">
                  <div className="font-medium">{row.title || "(untitled)"}</div>
                  <div className="text-xs text-muted-foreground">
                    {row.collection} #{row.entryNumber} · {row.sourceKind}
                    {row.isShortUrl ? ` · ${row.shortUrlProvider}` : ""}
                  </div>
                  <a className="break-all text-xs underline" href={row.url} target="_blank" rel="noreferrer">
                    {row.url}
                  </a>
                  {validateByUrl.get(row.url) && <CheckLine result={validateByUrl.get(row.url)!} />}
                </li>
              ))}
          </AuditList>
        )}

        {audit && filter === "no-url" && (
          <AuditList empty="Every citation already has a URL, or nothing matches.">
            {audit.withoutUrl
              .filter((row) => matchesQuery(query, [row.title, row.collection, row.sourceKind, row.chicagoText]))
              .map((row) => (
                <li key={row.id} className="space-y-1 px-3 py-2">
                  <div className="font-medium">{row.title || row.chicagoText.slice(0, 80)}</div>
                  <div className="text-xs text-muted-foreground">
                    {row.collection} #{row.entryNumber} · {row.sourceKind}
                    {row.isBook ? " · book" : ""}
                  </div>
                  <FindQueries queries={row.findQueries} found={findById.get(row.id)} />
                </li>
              ))}
          </AuditList>
        )}
      </CardContent>
    </Card>
  );
}

function AuditList({ children, empty }: { children: ReactNode; empty: string }) {
  const items = (Array.isArray(children) ? children : [children]).filter(Boolean);
  return (
    <ul className="max-h-[28rem] divide-y overflow-y-auto rounded-lg border">
      {items.length > 0 ? children : <li className="px-3 py-4 text-muted-foreground">{empty}</li>}
    </ul>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  );
}

function CheckLine({ result }: { result: ValidateResult }) {
  const tone =
    result.status === "valid"
      ? "text-emerald-700 dark:text-emerald-400"
      : result.status === "invalid" || result.status === "unsafe"
        ? "text-destructive"
        : "text-amber-700 dark:text-amber-400";
  return (
    <p className={`text-xs ${tone}`}>
      {result.status}
      {result.statusCode != null ? ` · HTTP ${result.statusCode}` : ""}
      {result.finalUrl ? ` → ${result.finalUrl}` : ""}
      {result.error ? ` · ${result.error}` : ""}
    </p>
  );
}

function FindQueries({ queries, found }: { queries: FindQuery[]; found?: FindResult }) {
  return (
    <div className="space-y-1">
      {found?.status === "found" && found.url && (
        <p className="text-xs text-emerald-700 dark:text-emerald-400">
          Found via {found.via}:{" "}
          <a className="underline" href={found.url} target="_blank" rel="noreferrer">
            {found.url}
          </a>
        </p>
      )}
      {found?.status === "not_found" && <p className="text-xs text-muted-foreground">No confident match.</p>}
      {found?.status === "error" && <p className="text-xs text-destructive">{found.error}</p>}
      {queries.length > 0 && (
        <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
          {queries.map((item) => (
            <a key={item.url} className="underline" href={item.url} target="_blank" rel="noreferrer">
              {item.label}
            </a>
          ))}
        </p>
      )}
    </div>
  );
}
