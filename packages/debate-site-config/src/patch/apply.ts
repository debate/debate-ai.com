/**
 * @fileoverview Apply one code locator to a TypeScript source string.
 */

import type { CodeLocator } from "../types";
import { patchTsNumberExport, patchTsStringExport } from "./ts-export";
import { patchTsArrayField, patchTsObjectField, patchTsRecordField } from "./ts-object";

/** Parse an editor string into the value a locator expects. */
export function parseEditValue(
  raw: string,
  valueKind: "string" | "number" | "nullish-number",
): string | number | null {
  const trimmed = raw.trim();
  if (valueKind === "string") return raw;
  if (valueKind === "nullish-number") {
    if (trimmed === "" || /^null$/i.test(trimmed) || /^unlimited$/i.test(trimmed)) return null;
    const n = Number(trimmed);
    if (!Number.isFinite(n)) throw new Error(`Expected a number or null, got "${raw}".`);
    return n;
  }
  const n = Number(trimmed);
  if (!Number.isFinite(n)) throw new Error(`Expected a number, got "${raw}".`);
  return n;
}

/** Rewrite `source` so the locator's field holds `raw` (editor string). */
export function applyCodeLocator(source: string, locator: CodeLocator, raw: string): string {
  switch (locator.type) {
    case "ts-string-export":
      return patchTsStringExport(source, locator.name, raw);
    case "ts-number-export": {
      const n = parseEditValue(raw, "number");
      return patchTsNumberExport(source, locator.name, n as number);
    }
    case "ts-array-field": {
      const value = parseEditValue(raw, locator.valueKind);
      return patchTsArrayField(
        source,
        locator.exportName,
        locator.idKey,
        locator.idValue,
        locator.field,
        value as string | number,
        locator.valueKind,
      );
    }
    case "ts-record-field": {
      const value = parseEditValue(raw, locator.valueKind);
      return patchTsRecordField(
        source,
        locator.exportName,
        locator.recordKey,
        locator.field,
        value,
        locator.valueKind,
      );
    }
    case "ts-object-field": {
      const value = parseEditValue(raw, "number") as number;
      return patchTsObjectField(source, locator.exportName, locator.field, value);
    }
    default: {
      const _exhaustive: never = locator;
      return _exhaustive;
    }
  }
}

/** Group locators that share a file so each file is fetched and committed once. */
export function groupCodeChangesByFile(
  changes: Array<{ locator: CodeLocator; value: string }>,
): Map<string, Array<{ locator: CodeLocator; value: string }>> {
  const byFile = new Map<string, Array<{ locator: CodeLocator; value: string }>>();
  for (const change of changes) {
    const list = byFile.get(change.locator.file) ?? [];
    list.push(change);
    byFile.set(change.locator.file, list);
  }
  return byFile;
}

/** Apply every change for one file, in order. */
export function applyCodeChangesToSource(
  source: string,
  changes: Array<{ locator: CodeLocator; value: string }>,
): string {
  let next = source;
  for (const change of changes) {
    next = applyCodeLocator(next, change.locator, change.value);
  }
  return next;
}
