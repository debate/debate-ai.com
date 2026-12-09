/**
 * OpenAlex scholar rankings as a compact CSV (name, h-index, field, subfield,
 * rating, ranking). The scrape CLI lives in `../scholar-rank.ts`.
 */
export {
  SCHOLAR_CSV_COLUMNS,
  buildScholarCsvRows,
  escapeCsvField,
  formatScholarsCsv,
  parseScholarsCsv,
  scholarRowToCsvLine,
  splitCsvLine,
  type DisciplineInput,
  type RankedScholarInput,
  type ScholarCsvColumn,
  type ScholarCsvRow,
} from "./csv";
