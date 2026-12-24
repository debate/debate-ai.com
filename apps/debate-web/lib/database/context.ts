/**
 * Cloudflare Workers context utilities for database access and per-request
 * visitor metadata (IP + geo captured at the Worker boundary).
 */

import { AsyncLocalStorage } from "async_hooks";
import { getDB } from "./index";
import {
  type D1EnvBindings,
  type D1Role,
  resolveD1Binding,
} from "./d1-roles";
import type { VisitorRequestMeta } from "@/lib/http/visitor-request";

interface CloudflareContext {
  env: D1EnvBindings;
  /** Set on interactive fetches; absent for cron / scheduled work. */
  visitor?: VisitorRequestMeta;
  /**
   * Set when a `/source/{slug}` load could not read D1 (overload or timeout)
   * and had no stale cache. Next Server Components can only fall back to
   * 401/403/404, so the Worker rewrites this request's HTML response to 503.
   */
  sourceBrowseBusy?: boolean;
  /**
   * Set when a watch page could not read D1 and rendered a busy body.
   * Same Worker 503 rewrite as {@link sourceBrowseBusy}.
   */
  pageBusy?: boolean;
}

// AsyncLocalStorage to maintain request context
const contextStorage = new AsyncLocalStorage<CloudflareContext>();

/**
 * Set Cloudflare context for the current request
 * Called by the worker entry point
 */
export function setCloudflareContext(env: any) {
  const store = contextStorage.getStore();
  if (store) {
    store.env = env;
  }
}

/**
 * Get Cloudflare context for the current request
 */
export function getCloudflareContext(): CloudflareContext | undefined {
  return contextStorage.getStore();
}

/**
 * Visitor IP + geo stamped at the Worker boundary for this request, when any.
 */
export function getVisitorRequestMeta(): VisitorRequestMeta | undefined {
  return contextStorage.getStore()?.visitor;
}

/**
 * Records that this request's source browse page has to answer 503.
 * A no-op outside {@link runWithContext} (tests, cron).
 */
export function markSourceBrowseBusy(): void {
  const store = contextStorage.getStore();
  if (store) store.sourceBrowseBusy = true;
}

/** Whether {@link markSourceBrowseBusy} ran on this request. */
export function sourceBrowseWasBusy(): boolean {
  return Boolean(contextStorage.getStore()?.sourceBrowseBusy);
}

/** Records that this request's HTML page has to answer 503. */
export function markPageBusy(): void {
  const store = contextStorage.getStore();
  if (store) store.pageBusy = true;
}

/** Whether {@link markPageBusy} ran on this request. */
export function pageWasBusy(): boolean {
  return Boolean(contextStorage.getStore()?.pageBusy);
}

/**
 * Get database instance with automatic D1 binding detection.
 *
 * Pass `"corpus"` for shared content tables (videos, cards, caselist, …). Until
 * `D1_USE_CORPUS` is set and `debate_db_corpus` is bound, corpus still resolves
 * to the app DB — see ./d1-roles.ts.
 */
export async function getDBFromContext(role: D1Role = "app") {
  const context = getCloudflareContext();
  const d1 = resolveD1Binding(context?.env, role);
  return getDB(d1, role);
}

/**
 * Shared content corpus DB (videos, debate cards, caselist, sync history).
 * Falls back to the app DB until corpus routing is enabled.
 */
export async function getCorpusDBFromContext() {
  return getDBFromContext("corpus");
}

/**
 * Run a function with Cloudflare context
 * Used by worker entry point to wrap request handlers
 */
export function runWithContext<T>(env: any, fn: () => T, visitor?: VisitorRequestMeta): T {
  return contextStorage.run({ env, visitor }, fn);
}
