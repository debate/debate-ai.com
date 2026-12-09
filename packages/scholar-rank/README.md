# `@debate-ai/scholar-rank`

OpenAlex scholar rankings by field and subfield, stored as a **compact CSV**.

## Committed artifact

`out/scholars.csv` columns:

| Column | Meaning |
| --- | --- |
| `name` | Scholar display name |
| `h_index` | OpenAlex h-index |
| `field` | Primary field |
| `subfield` | Ranked subfield (empty for the few field-only rows) |
| `subfield_rating` | Tier score within that ranking (e.g. `9.9`) |
| `subfield_ranking` | 1-based rank within that subfield (or field) |

Scrape intermediates (`authors.ndjson`, `results.json`, per-field JSON, logs, cursor) are gitignored and rebuilt locally.

## Scrape / rebuild

```bash
export OPENALEX_API_KEY=…   # free key: https://openalex.org
bun scholar-rank.ts         # scrape + write out/scholars.csv
bun scholar-rank.ts --classify-only   # rebuild CSV from local authors.ndjson
```

## Library

```ts
import { parseScholarsCsv } from "@debate-ai/scholar-rank";
```
