/**
 * Compact scholar ranking CSV: one row per ranked placement with only the
 * fields we keep on disk (name, h-index, field, subfield, rating, ranking).
 */

export const SCHOLAR_CSV_COLUMNS = [
  "name",
  "h_index",
  "field",
  "subfield",
  "subfield_rating",
  "subfield_ranking",
] as const;

export type ScholarCsvColumn = (typeof SCHOLAR_CSV_COLUMNS)[number];

export interface ScholarCsvRow {
  name: string;
  h_index: number;
  field: string;
  subfield: string;
  /** Tier score within the subfield (or field when no subfield), e.g. 9.9. */
  subfield_rating: number;
  /** 1-based rank within the subfield (or field when no subfield). */
  subfield_ranking: number;
}

/** Escape one CSV field (RFC 4180-ish: quote when needed). */
export function escapeCsvField(value: string | number): string {
  const text = String(value);
  if (/[",\n\r]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

export function scholarRowToCsvLine(row: ScholarCsvRow): string {
  return [
    escapeCsvField(row.name),
    escapeCsvField(row.h_index),
    escapeCsvField(row.field),
    escapeCsvField(row.subfield),
    escapeCsvField(row.subfield_rating),
    escapeCsvField(row.subfield_ranking),
  ].join(",");
}

export function formatScholarsCsv(rows: readonly ScholarCsvRow[]): string {
  const header = SCHOLAR_CSV_COLUMNS.join(",");
  if (rows.length === 0) return `${header}\n`;
  return `${header}\n${rows.map(scholarRowToCsvLine).join("\n")}\n`;
}

/** Minimal CSV line split that understands quoted commas and `""` escapes. */
export function splitCsvLine(line: string): string[] {
  const fields: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        current += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
      continue;
    }
    if (ch === ",") {
      fields.push(current);
      current = "";
      continue;
    }
    current += ch;
  }
  fields.push(current);
  return fields;
}

export function parseScholarsCsv(text: string): ScholarCsvRow[] {
  const lines = text.split(/\r?\n/).filter((line) => line.length > 0);
  if (lines.length === 0) return [];
  const header = splitCsvLine(lines[0]);
  const expected = [...SCHOLAR_CSV_COLUMNS];
  if (header.length !== expected.length || expected.some((col, i) => header[i] !== col)) {
    throw new Error(`scholars.csv header must be ${expected.join(",")}`);
  }
  const rows: ScholarCsvRow[] = [];
  for (let i = 1; i < lines.length; i++) {
    const fields = splitCsvLine(lines[i]);
    if (fields.length !== expected.length) {
      throw new Error(`scholars.csv line ${i + 1}: expected ${expected.length} fields, got ${fields.length}`);
    }
    rows.push({
      name: fields[0],
      h_index: Number(fields[1]),
      field: fields[2],
      subfield: fields[3],
      subfield_rating: Number(fields[4]),
      subfield_ranking: Number(fields[5]),
    });
  }
  return rows;
}

export interface RankedScholarInput {
  id: string;
  display_name: string;
  h_index: number;
  rank: number;
  score: number;
  primary_field?: string | null;
}

export interface DisciplineInput {
  kind: "field" | "subfield";
  name: string;
  scholars: RankedScholarInput[];
}

/**
 * Flatten ranked field/subfield groups into slim CSV rows. Prefers subfield
 * placements; scholars who only appear under a field get one row with an empty
 * subfield and that field's rank/score.
 */
export function buildScholarCsvRows(disciplines: Iterable<DisciplineInput>): ScholarCsvRow[] {
  const subfieldIds = new Set<string>();
  const rows: ScholarCsvRow[] = [];

  for (const disc of disciplines) {
    if (disc.kind !== "subfield") continue;
    for (const s of disc.scholars) {
      subfieldIds.add(s.id);
      rows.push({
        name: s.display_name,
        h_index: s.h_index,
        field: s.primary_field ?? "",
        subfield: disc.name,
        subfield_rating: s.score,
        subfield_ranking: s.rank,
      });
    }
  }

  const fieldOnlySeen = new Set<string>();
  for (const disc of disciplines) {
    if (disc.kind !== "field") continue;
    for (const s of disc.scholars) {
      if (subfieldIds.has(s.id) || fieldOnlySeen.has(s.id)) continue;
      fieldOnlySeen.add(s.id);
      rows.push({
        name: s.display_name,
        h_index: s.h_index,
        field: disc.name,
        subfield: "",
        subfield_rating: s.score,
        subfield_ranking: s.rank,
      });
    }
  }

  rows.sort(
    (a, b) =>
      Number(a.subfield === "") - Number(b.subfield === "") ||
      a.subfield.localeCompare(b.subfield) ||
      a.subfield_ranking - b.subfield_ranking ||
      a.name.localeCompare(b.name),
  );
  return rows;
}
