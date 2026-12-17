"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "../../../ui/primitives/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "../../../ui/primitives/card";

interface SheetsStatus {
  configured: boolean;
  emailSet: boolean;
  privateKeySet: boolean;
  spreadsheetId: string | null;
  spreadsheetUrl: string | null;
}

interface ExportResult {
  spreadsheetId: string;
  spreadsheetUrl: string;
  created: boolean;
  sheets: Array<{ title: string; kind: "format" | "feature"; rows: number }>;
  totalRows: number;
  backend: string;
}

/**
 * Push the whole-library video index into a Google Sheets workbook — one sheet
 * per debate format (`Fmt · …`) and per lecture feature shelf (`Feat · …`).
 * Lives under Admin → Backups next to the SQL backup (apps/debate-web/lib/admin/video-index-sheets.ts).
 */
export function VideoIndexSheetsPanel() {
  const [status, setStatus] = useState<SheetsStatus | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ExportResult | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/video-index-sheets");
      const body = await res.json();
      if (!res.ok) throw new Error(body?.details || body?.error || "Failed to load Sheets status");
      setStatus(body);
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleExport = async () => {
    setIsExporting(true);
    setError(null);
    setResult(null);
    try {
      const res = await fetch("/api/admin/video-index-sheets", { method: "POST" });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.details || body?.error || "Export failed");
      setResult(body as ExportResult);
      await load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setIsExporting(false);
    }
  };

  const formatCount = result?.sheets.filter((sheet) => sheet.kind === "format").length ?? 0;
  const featureCount = result?.sheets.filter((sheet) => sheet.kind === "feature").length ?? 0;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Video index → Google Sheets</CardTitle>
        <CardDescription>
          Export the library index the site caches for search — one worksheet per debate format
          (<code>Fmt · PF</code>, <code>Fmt · LD</code>, …) and one per lecture feature shelf (
          <code>Feat · Demo Debates</code>, …). Uses a Google service account (
          <code>GOOGLE_SERVICE_ACCOUNT_EMAIL</code> / <code>GOOGLE_PRIVATE_KEY</code>). Set{" "}
          <code>GOOGLE_VIDEO_INDEX_SPREADSHEET_ID</code> to update an existing workbook; leave it
          unset to create a new one (share that sheet with the service account email afterwards).
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {status && (
          <p className="text-muted-foreground text-sm">
            {status.configured
              ? status.spreadsheetId
                ? "Service account is set. Exports update the configured spreadsheet."
                : "Service account is set. The next export will create a new spreadsheet."
              : "Not configured — add GOOGLE_SERVICE_ACCOUNT_EMAIL and GOOGLE_PRIVATE_KEY as Worker secrets."}
            {!status.emailSet && status.privateKeySet ? " (email missing)" : null}
            {status.emailSet && !status.privateKeySet ? " (private key missing)" : null}
          </p>
        )}
        {!status && !error && <p className="text-muted-foreground text-sm">Loading…</p>}

        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={handleExport} disabled={isExporting || !status?.configured}>
            {isExporting ? "Exporting…" : "Export video index to Sheets"}
          </Button>
          {(result?.spreadsheetUrl || status?.spreadsheetUrl) && (
            <a
              className="text-sm underline"
              href={result?.spreadsheetUrl ?? status?.spreadsheetUrl ?? undefined}
              target="_blank"
              rel="noreferrer"
            >
              Open spreadsheet
            </a>
          )}
        </div>

        {error && <p className="text-destructive text-sm">{error}</p>}
        {result && (
          <p className="text-muted-foreground text-sm">
            {result.created ? "Created" : "Updated"} workbook with {result.totalRows.toLocaleString()}{" "}
            videos across {formatCount} format sheet{formatCount === 1 ? "" : "s"} and {featureCount}{" "}
            feature sheet{featureCount === 1 ? "" : "s"} ({result.backend} index).
          </p>
        )}
      </CardContent>
    </Card>
  );
}
