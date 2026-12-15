/**
 * @fileoverview Replace a top-level `export const NAME = …` in a TypeScript
 * source file. String values are JSON-encoded; numbers are written raw.
 */

function exportPattern(name: string): RegExp {
  return new RegExp(`(export\\s+const\\s+${name}\\s*=\\s*)([^;\\n]+)`, "m");
}

export function patchTsStringExport(source: string, name: string, value: string): string {
  const next = JSON.stringify(value);
  const pattern = exportPattern(name);
  if (!pattern.test(source)) {
    throw new Error(`Could not find export const ${name} in the source file.`);
  }
  return source.replace(pattern, `$1${next}`);
}

export function patchTsNumberExport(source: string, name: string, value: number): string {
  if (!Number.isFinite(value)) throw new Error(`${name}: value must be a finite number.`);
  const pattern = exportPattern(name);
  if (!pattern.test(source)) {
    throw new Error(`Could not find export const ${name} in the source file.`);
  }
  return source.replace(pattern, `$1${value}`);
}
