/**
 * @fileoverview Pure model for the "Where each tool saves" list in Settings →
 * General's Account sync panel (`components/tools/sync/ToolSyncStatusPanel`).
 *
 * The per-tool header line and badge were removed from `ToolPageHeader` on
 * purpose (auto-sync is the model; no per-page Save now), which left
 * `describeToolStorage` and `toolSyncBadgeState` with no caller. This puts the
 * same answers in one place instead: for every tool in the catalog that keeps
 * anything of its own, where it is saved and whether its synced collections
 * are currently in sync. A tool with its own SQL table reads "Sign in to save"
 * rather than "Saved to account" while signed out (`sync.enabled` is the
 * signed-in flag `useToolRecordSync` publishes), and every row's line follows
 * the same flag, so a guest reads "once you sign in" / "kept on this device
 * until you sign in" instead of being told their items are already saved.
 * Tools that only show other tools' or public data
 * (`kind: "derived"`) are left out.
 *
 * It is the one model behind that list: an earlier, flat duplicate
 * (`tool-storage-rows.ts`, rendered as a second "Where each tool saves" right
 * under the first) was folded into this one, keeping its name filter.
 *
 * @module lib/tools/tool-storage-overview
 */

import type { ToolRecordHydrationResult } from "@debate-ai/research-evidence/src/account-sync/tool-record-mirror"
import { STORAGE_PAGES_OUTSIDE_CATALOG, describeToolStorage, resolveToolStorage } from "./tool-storage"
import { toolSyncBadgeState } from "./tool-sync-status"
import { buildSavedDataManageHref } from "../settings/saved-data-manage-link"

/**
 * Row status: a synced collection's state, `"account"` for a tool with its own
 * SQL table, or `"signIn"` for that same tool while nobody is signed in (its
 * items only exist in the account, so "Saved to account" would be untrue).
 */
export type ToolStorageRowStatus =
  | { kind: "account" }
  | { kind: "signIn" }
  | { kind: "local" }
  | { kind: "syncing" }
  | { kind: "synced" }
  | { kind: "failed"; error: string }

export interface ToolStorageRow {
  href: string
  label: string
  /** `describeToolStorage`'s plain-language line for the current sign-in state. */
  where: string
  status: ToolStorageRowStatus
  /**
   * Settings → Saved to your account → Tool data → **Manage** for this tool's
   * records (`/settings?manage=tools:<collection>#saved-data`). Set only while
   * signed in, for a tool backed by exactly one synced collection — a tool with
   * several would need one link per collection, so it keeps its tool link only.
   */
  manageHref?: string
}

export interface ToolStorageGroup {
  heading: string
  rows: ToolStorageRow[]
}

export interface ToolStorageOverviewSync {
  enabled: boolean
  reconciled: boolean
  results: readonly ToolRecordHydrationResult[]
}

/** Minimal catalog shape, so this stays testable without the icon-laden `TOOL_GROUPS`. */
export interface ToolStorageCatalogGroup {
  heading: string
  tools: readonly { href: string; label: string }[]
}

export interface ToolStorageOverviewOptions {
  /**
   * Case-insensitive text matched against each tool's label and its group's
   * heading (so "practice" keeps the whole Practice group). Blank keeps every
   * row.
   */
  query?: string
}

/**
 * One group per catalog heading, in catalog order, each listing the tools that
 * store something. A tool listed under two headings appears once, under the
 * first — also when a `query` hides it there, so filtering never moves a tool
 * to another group. Empty groups are dropped.
 */
export function buildToolStorageOverview(
  groups: readonly ToolStorageCatalogGroup[],
  sync: ToolStorageOverviewSync,
  { query = "" }: ToolStorageOverviewOptions = {},
): ToolStorageGroup[] {
  const needle = query.trim().toLowerCase()
  const seen = new Set<string>()
  const out: ToolStorageGroup[] = []
  for (const group of groups) {
    const rows: ToolStorageRow[] = []
    const headingMatches = !needle || group.heading.toLowerCase().includes(needle)
    for (const tool of group.tools) {
      if (seen.has(tool.href)) continue
      seen.add(tool.href)
      if (!headingMatches && !tool.label.toLowerCase().includes(needle)) continue
      const storage = resolveToolStorage(tool.href)
      const where = describeToolStorage(storage, { signedIn: sync.enabled })
      if (!storage || !where) continue
      let status: ToolStorageRowStatus
      if (storage.kind === "sql") {
        status = sync.enabled ? { kind: "account" } : { kind: "signIn" }
      } else if (storage.kind === "synced" && storage.sql && !sync.enabled) {
        // Its row starts "Saved to your account: <items>", which only holds once
        // signed in; "This device only" beside that line contradicted it.
        status = { kind: "signIn" }
      } else {
        const badge = toolSyncBadgeState(tool.href, sync, storage.kind === "synced" ? storage.collections : [])
        // `none` cannot happen for a resolved synced tool unless every key was
        // dropped as unknown; treat it as kept on this device.
        status = badge.kind === "none" ? { kind: "local" } : badge
      }
      const row: ToolStorageRow = { href: tool.href, label: tool.label, where, status }
      if (sync.enabled && storage.kind === "synced" && storage.collections.length === 1) {
        row.manageHref = buildSavedDataManageHref({ section: "tools", key: storage.collections[0] })
      }
      rows.push(row)
    }
    if (rows.length > 0) out.push({ heading: group.heading, rows })
  }
  return out
}

/**
 * The groups "Where each tool saves" lists: pages outside the `/tools` catalog
 * that save to the account (flows and rounds on `/debate`) first, then the
 * catalog. `ToolStorageList` and `ToolSyncStatusPanel` both use it so the list
 * and the panel's account-tool count agree.
 */
export function withStoragePagesOutsideCatalog(
  groups: readonly ToolStorageCatalogGroup[],
): ToolStorageCatalogGroup[] {
  return [...STORAGE_PAGES_OUTSIDE_CATALOG, ...groups]
}

/** Number of rows across every group. */
export function countToolStorageRows(groups: readonly ToolStorageGroup[]): number {
  return groups.reduce((count, group) => count + group.rows.length, 0)
}

/** Short status label shown beside each row. */
export function toolStorageStatusLabel(status: ToolStorageRowStatus): string {
  switch (status.kind) {
    case "account":
      return "Saved to account"
    case "signIn":
      return "Sign in to save"
    case "local":
      return "This device only"
    case "syncing":
      return "Syncing…"
    case "synced":
      return "Synced"
    case "failed":
      return "Couldn't sync"
  }
}
