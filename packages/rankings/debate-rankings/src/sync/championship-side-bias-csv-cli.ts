/**
 * @fileoverview CLI: fill `data/championship-side-bias.json` from the round
 * CSVs in `debate-rankings-sync-data` (no Tabroom login needed), for the
 * seasons that repository archives.
 *
 *   bun run import-side-bias -- --season 2025-26
 *   bun run import-side-bias -- --season 2025-26 --rankings-dir ../debate-rankings-sync-data
 *
 * Reads `<rankings-dir>/archive/<season>/tournaments/<dataset>/<toc|ndt>/Tabroom-*.csv`
 * for each format, skipping formats whose championship folder is absent. Rows
 * for other seasons already in the file are kept.
 * @module sync/championship-side-bias-csv-cli
 */

import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { SIDE_BIAS_FORMATS, type SideBiasDataset } from "../side-bias";
import {
  RANKINGS_CHAMPIONSHIP_FOLDERS,
  mergeSideBiasRecord,
  recordFromRoundCsvs,
} from "./championship-side-bias-csv";

const { values } = parseArgs({
  options: {
    season: { type: "string" },
    "rankings-dir": { type: "string", default: new URL("../../../debate-rankings-sync-data", import.meta.url).pathname },
  },
});

const season = values.season?.match(/^(\d{4})-(\d{2})$/);
if (!season) {
  console.error("--season is required, as in 2025-26");
  process.exit(1);
}
const year = Number(season[1]) + 1;
const root = values["rankings-dir"]!;

const output = new URL("../../data/championship-side-bias.json", import.meta.url);
const dataset: SideBiasDataset = JSON.parse(readFileSync(output, "utf8"));
let records = dataset.records;

for (const format of SIDE_BIAS_FORMATS) {
  const { dataset: folder, slug } = RANKINGS_CHAMPIONSHIP_FOLDERS[format];
  const dir = join(root, "archive", values.season!, "tournaments", folder, slug);
  if (!existsSync(dir)) {
    console.log(`${format} ${year}: no ${dir}`);
    continue;
  }
  const texts = readdirSync(dir)
    .filter((name) => /^Tabroom-\d+\.csv$/.test(name))
    .sort()
    .map((name) => readFileSync(join(dir, name), "utf8"));
  const record = recordFromRoundCsvs(format, year, texts);
  if (!record) {
    console.log(`${format} ${year}: no decided rounds in ${dir}`);
    continue;
  }
  records = mergeSideBiasRecord(records, record);
  console.log(`${format} ${year}: ${record.rounds} rounds (${record.elimRounds} elim) from ${texts.length} round files`);
}

writeFileSync(output, `${JSON.stringify({ generatedAt: new Date().toISOString(), records }, null, 2)}\n`);
console.log(`wrote ${records.length} season rows`);
