/**
 * @fileoverview First-run detection: a deploy with no site identity (or other
 * required fields) should open the config gate before the rest of admin.
 */

import type { SiteConfigItem, SiteConfigPart, SiteConfigReport } from "./types";

const EMPTY = new Set(["", "not set", "change me", "changeme", "todo", "tbd"]);

/** True when a required field has no meaningful value yet. */
export function isEmptyConfigValue(item: Pick<SiteConfigItem, "value" | "editValue" | "secret" | "secretSet">): boolean {
  if (item.secret) return !item.secretSet;
  const raw = (item.editValue ?? item.value ?? "").trim().toLowerCase();
  return EMPTY.has(raw);
}

/** True when any `required` item across the parts is empty. */
export function needsFirstRunSetup(parts: SiteConfigPart[]): boolean {
  for (const part of parts) {
    for (const group of part.groups) {
      for (const item of group.items) {
        if (item.required && isEmptyConfigValue(item)) return true;
      }
    }
  }
  return false;
}

/** Convenience over a full report. */
export function reportNeedsSetup(report: Pick<SiteConfigReport, "parts" | "needsSetup">): boolean {
  return report.needsSetup || needsFirstRunSetup(report.parts);
}

/** Required items that still need a value — what the first-run dialog edits. */
export function missingRequiredItems(parts: SiteConfigPart[]): SiteConfigItem[] {
  const missing: SiteConfigItem[] = [];
  for (const part of parts) {
    for (const group of part.groups) {
      for (const item of group.items) {
        if (item.required && isEmptyConfigValue(item)) missing.push(item);
      }
    }
  }
  return missing;
}
