/**
 * @fileoverview D1 store for unique-IP homepage download-button clicks.
 *
 * Clients POST `/api/downloads/click` with one of the six store targets; this
 * module hashes the visitor IP (never stored raw) and inserts at most one row
 * per `(ip_hash, download_target)`. The Features panel reads the per-target
 * counts back to drive the download counters, and Amplitude only receives a
 * "Download Clicked" event when a row is newly inserted.
 *
 * @module lib/downloads/download-click-store
 */
import { sql } from "drizzle-orm";
import type { getDBFromContext } from "@/lib/database/context";
import {
  DOWNLOAD_TARGETS,
  emptyDownloadCounts,
  isDownloadTarget,
  type DownloadTarget,
} from "@debate-ai/webview/lib/analytics/amplitude/download-clicks";

type Database = Awaited<ReturnType<typeof getDBFromContext>>;

const DDL: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS "app_download_clicks" (
  "id" integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  "ip_hash" text NOT NULL,
  "download_target" text NOT NULL,
  "clicked_at" integer DEFAULT (unixepoch()) NOT NULL,
  UNIQUE("ip_hash", "download_target")
)`,
  `CREATE INDEX IF NOT EXISTS "idx_app_download_clicks_target" ON "app_download_clicks" ("download_target", "clicked_at")`,
];

let ensured: Promise<void> | null = null;

/** Creates the table once per isolate; a failure is forgotten and retried. */
export function ensureDownloadClickTable(db: Database): Promise<void> {
  ensured ??= (async () => {
    for (const statement of DDL) await db.run(sql.raw(statement));
  })();
  ensured.catch(() => {
    ensured = null;
  });
  return ensured;
}

/** Salted SHA-256 of a client address, so raw IPs are never stored. */
export async function hashDownloadClickAddress(ip: string | null): Promise<string | null> {
  if (!ip) return null;
  const bytes = new TextEncoder().encode(`debate-ai-download-click:${ip}`);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Records one unique download click. Re-inserts of the same `(ip, target)` are
 * ignored so counters and Amplitude stay one-per-visitor per button.
 */
export async function recordDownloadClick(
  db: Database,
  ipHash: string,
  downloadTarget: DownloadTarget,
  now: number = Math.floor(Date.now() / 1000),
): Promise<{ inserted: boolean }> {
  if (!isDownloadTarget(downloadTarget)) {
    throw new Error(`Unknown download target: ${String(downloadTarget)}`);
  }
  const result = await db.run(
    sql`INSERT OR IGNORE INTO app_download_clicks (ip_hash, download_target, clicked_at)
        VALUES (${ipHash}, ${downloadTarget}, ${now})`,
  );
  return { inserted: (result.rowsAffected ?? 0) > 0 };
}

/** Unique-IP click counts per store button, plus the sum across all targets. */
export async function loadDownloadClickCounts(
  db: Database,
): Promise<{ counts: Record<DownloadTarget, number>; total: number }> {
  const counts = emptyDownloadCounts();
  const rows = (await db.all(
    sql`SELECT download_target AS downloadTarget, COUNT(*) AS clicks
        FROM app_download_clicks
        GROUP BY download_target`,
  )) as { downloadTarget: string; clicks: number }[];

  let total = 0;
  for (const row of rows) {
    if (!isDownloadTarget(row.downloadTarget)) continue;
    const clicks = Number(row.clicks ?? 0);
    counts[row.downloadTarget] = clicks;
    total += clicks;
  }
  return { counts, total };
}

/** Re-export the shared target list for route validation. */
export { DOWNLOAD_TARGETS, isDownloadTarget, type DownloadTarget };

/** Test-only: forget that the table was already created. */
export function resetEnsuredDownloadClickTable(): void {
  ensured = null;
}
