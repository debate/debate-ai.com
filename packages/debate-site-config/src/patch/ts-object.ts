/**
 * @fileoverview Patch fields inside exported arrays, records, and plain
 * objects — e.g. `PLANS[id].paymentLink`, `TIER_LIMITS[free].llmRequestsPerDay`,
 * `SUGGESTION_RATE_LIMIT.perHour`.
 */

function encode(value: string | number | null, kind: "string" | "number" | "nullish-number"): string {
  if (kind === "string") return JSON.stringify(String(value ?? ""));
  if (kind === "nullish-number") {
    if (value === null) return "null";
    const n = typeof value === "number" ? value : Number(value);
    if (!Number.isFinite(n)) throw new Error("Value must be a number or null.");
    return String(n);
  }
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) throw new Error("Value must be a finite number.");
  return String(n);
}

/**
 * Finds the object in `export const NAME = [ … ]` whose `idKey: "idValue"`
 * matches, then replaces `field:` inside that object.
 */
export function patchTsArrayField(
  source: string,
  exportName: string,
  idKey: string,
  idValue: string,
  field: string,
  value: string | number,
  valueKind: "string" | "number",
): string {
  const exportMatch = source.match(new RegExp(`export\\s+const\\s+${exportName}(?:\\s*:\\s*[^=]+)?\\s*=\\s*\\[`));
  if (!exportMatch || exportMatch.index === undefined) {
    throw new Error(`Could not find export const ${exportName} = […].`);
  }
  const from = exportMatch.index + exportMatch[0].length - 1;
  const end = findMatchingBracket(source, from, "[", "]");
  const arrayBody = source.slice(from, end + 1);

  const idPattern = new RegExp(`${idKey}\\s*:\\s*${JSON.stringify(idValue)}`);
  const idMatch = idPattern.exec(arrayBody);
  if (!idMatch || idMatch.index === undefined) {
    throw new Error(`Could not find ${exportName} entry with ${idKey}=${idValue}.`);
  }

  const objectStart = arrayBody.lastIndexOf("{", idMatch.index);
  if (objectStart < 0) throw new Error(`Could not find the object for ${idValue}.`);
  const objectEnd = findMatchingBracket(arrayBody, objectStart, "{", "}");
  const objectBody = arrayBody.slice(objectStart, objectEnd + 1);
  const patchedObject = replaceField(objectBody, field, encode(value, valueKind));
  const patchedArray = arrayBody.slice(0, objectStart) + patchedObject + arrayBody.slice(objectEnd + 1);
  return source.slice(0, from) + patchedArray + source.slice(end + 1);
}

/**
 * Inside `export const NAME = { … "recordKey": { … field: … } … }`, replace
 * `field` under the named record key.
 */
export function patchTsRecordField(
  source: string,
  exportName: string,
  recordKey: string,
  field: string,
  value: string | number | null,
  valueKind: "number" | "nullish-number",
): string {
  const exportMatch = source.match(new RegExp(`export\\s+const\\s+${exportName}(?:\\s*:\\s*[^=]+)?\\s*=\\s*\\{`));
  if (!exportMatch || exportMatch.index === undefined) {
    throw new Error(`Could not find export const ${exportName} = {…}.`);
  }
  const from = exportMatch.index + exportMatch[0].length - 1;
  const end = findMatchingBracket(source, from, "{", "}");
  const recordBody = source.slice(from, end + 1);

  const keyPattern = new RegExp(`(?:^|[,\\s])(?:"${escapeRegExp(recordKey)}"|${escapeRegExp(recordKey)})\\s*:\\s*\\{`, "m");
  const keyMatch = keyPattern.exec(recordBody);
  if (!keyMatch || keyMatch.index === undefined) {
    throw new Error(`Could not find ${exportName}[${recordKey}].`);
  }
  const braceAt = recordBody.indexOf("{", keyMatch.index);
  const nestedEnd = findMatchingBracket(recordBody, braceAt, "{", "}");
  const nested = recordBody.slice(braceAt, nestedEnd + 1);
  const patchedNested = replaceField(nested, field, encode(value, valueKind));
  const patchedRecord = recordBody.slice(0, braceAt) + patchedNested + recordBody.slice(nestedEnd + 1);
  return source.slice(0, from) + patchedRecord + source.slice(end + 1);
}

/** Replace `field:` on a top-level exported object (`export const NAME = { field: … }`). */
export function patchTsObjectField(
  source: string,
  exportName: string,
  field: string,
  value: number,
): string {
  const exportMatch = source.match(new RegExp(`export\\s+const\\s+${exportName}(?:\\s*:\\s*[^=]+)?\\s*=\\s*\\{`));
  if (!exportMatch || exportMatch.index === undefined) {
    throw new Error(`Could not find export const ${exportName} = {…}.`);
  }
  const from = exportMatch.index + exportMatch[0].length - 1;
  const end = findMatchingBracket(source, from, "{", "}");
  const body = source.slice(from, end + 1);
  const patched = replaceField(body, field, encode(value, "number"));
  return source.slice(0, from) + patched + source.slice(end + 1);
}

function replaceField(objectBody: string, field: string, encoded: string): string {
  const pattern = new RegExp(`(${field}\\s*:\\s*)([^,}\\n]+)`);
  if (!pattern.test(objectBody)) {
    throw new Error(`Could not find field ${field} in the object.`);
  }
  return objectBody.replace(pattern, `$1${encoded}`);
}

function findMatchingBracket(source: string, openIndex: number, open: string, close: string): number {
  let depth = 0;
  let inString: '"' | "'" | "`" | null = null;
  let escape = false;
  for (let i = openIndex; i < source.length; i++) {
    const ch = source[i]!;
    if (inString) {
      if (escape) {
        escape = false;
        continue;
      }
      if (ch === "\\") {
        escape = true;
        continue;
      }
      if (ch === inString) inString = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      inString = ch;
      continue;
    }
    if (ch === open) depth++;
    else if (ch === close) {
      depth--;
      if (depth === 0) return i;
    }
  }
  throw new Error(`Unbalanced ${open}${close} starting at ${openIndex}.`);
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
