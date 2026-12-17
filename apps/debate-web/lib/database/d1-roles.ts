/**
 * Dual-D1 capacity split: app DB vs shared corpus DB.
 *
 * Production `debate-ai-db` is at Cloudflare's ~10GB D1 cap. A second database
 * (`debate-ai-db-corpus`, binding `debate_db_corpus`) holds the shared content
 * tables that dominate growth — videos, debate cards / FTS, caselist docs, and
 * their sync/import history — so total capacity can approach ~20GB.
 *
 * Cutover is gated by `D1_USE_CORPUS` (Worker var / secret). Until that flag is
 * truthy, every `getCorpusDB*()` call still resolves to `debate_db`, so shipping
 * the binding and schema is safe before the data copy finishes. After the copy,
 * set the flag, verify content routes, then DROP the moved tables from the app
 * DB to free space (see packages/platform/debate-help-docs/dev-docs/setup/deploy.md).
 *
 * @module lib/database/d1-roles
 */

import { BACKUP_TABLES } from "@/lib/admin/db-backup";

/** Which logical database a query should hit. */
export type D1Role = "app" | "corpus";

/** Wrangler binding names. */
export const D1_APP_BINDING = "debate_db" as const;
export const D1_CORPUS_BINDING = "debate_db_corpus" as const;

/** Cloudflare database names (wrangler `d1 execute` / migrate-d1). */
export const D1_APP_DATABASE_NAME = "debate-ai-db" as const;
export const D1_CORPUS_DATABASE_NAME = "debate-ai-db-corpus" as const;

/**
 * Tables that live on the corpus DB after cutover.
 *
 * Starts from the content-backup allowlist (no user-account data), then adds
 * the FTS / caselist satellites that grow with card imports and would otherwise
 * keep filling the app DB.
 */
export const CORPUS_TABLES: readonly string[] = Object.freeze([
  ...BACKUP_TABLES.map((table) => table.name),
  // Card search FTS (created at runtime; external-content over debate_cards).
  "debate_cards_fts",
  "debate_cards_fts_state",
  "debate_cards_body_fts",
  "debate_cards_body_fts_config",
  "debate_cards_body_fts_data",
  "debate_cards_body_fts_docsize",
  "debate_cards_body_fts_idx",
  "debate_cards_vocab",
  // Card / caselist satellites not in the scrubbed backup allowlist.
  "debate_card_sources",
  "debate_card_url_checks",
  "caselist_team_pages",
  "caselist_team_rounds",
  "caselist_team_cites",
  "caselist_cmir_state",
  "caselist_cmir_docs",
  "video_durations",
  // Guest watch beacons are written by the videos stack (corpus-bound helpers).
  "guest_video_watches",
]);

const CORPUS_TABLE_SET = new Set(CORPUS_TABLES);

/** True when `table` is part of the corpus split (case-sensitive SQLite names). */
export function isCorpusTable(table: string): boolean {
  return CORPUS_TABLE_SET.has(table);
}

/**
 * Truthy Worker / process env values that activate corpus routing.
 * Accepts the usual ops spellings so a dashboard toggle is hard to get wrong.
 */
export function isCorpusRoutingEnabled(
  env: { D1_USE_CORPUS?: string | boolean | null } | null | undefined,
): boolean {
  const raw = env?.D1_USE_CORPUS;
  if (raw === true) return true;
  if (typeof raw !== "string") return false;
  const value = raw.trim().toLowerCase();
  return value === "1" || value === "true" || value === "yes" || value === "on";
}

export type D1EnvBindings = {
  debate_db?: D1Database;
  debate_db_corpus?: D1Database;
  D1_USE_CORPUS?: string | boolean | null;
  [key: string]: unknown;
};

/**
 * Picks the D1 binding for a role.
 *
 * Corpus requests only leave the app DB when routing is enabled **and** the
 * corpus binding is present; otherwise they fall back to `debate_db` so local
 * Miniflare and pre-cutover deploys keep working on one database.
 */
export function resolveD1Binding(
  env: D1EnvBindings | null | undefined,
  role: D1Role = "app",
): D1Database | undefined {
  if (role === "corpus" && isCorpusRoutingEnabled(env) && env?.debate_db_corpus) {
    return env.debate_db_corpus;
  }
  return env?.debate_db;
}

/** Database names migrate-d1 / seed scripts should keep in schema sync. */
export function d1DatabaseNamesForMigrate(): string[] {
  const fromEnv = process.env.D1_DATABASE_NAMES?.split(/[,\s]+/).map((name) => name.trim()).filter(Boolean);
  if (fromEnv?.length) return fromEnv;
  const single = process.env.D1_DATABASE_NAME?.trim();
  if (single) return [single];
  return [D1_APP_DATABASE_NAME, D1_CORPUS_DATABASE_NAME];
}
