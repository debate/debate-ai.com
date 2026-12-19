/**
 * Writes the Tabroom Drizzle catalog and its dev-docs page from the vendored
 * kysely-codegen types. Run from the repo root:
 *
 *   bun .github/scripts/write-tabroom-drizzle.ts
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import {
  KYSELY_TABROOM_SCHEMA_REL,
  parseKyselyTabroomSchema,
  renderTabroomDrizzleDoc,
  renderTabroomDrizzleSchema,
} from "../../apps/debate-web/lib/database/tabroom-drizzle-convert";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

const kysely = readFileSync(join(repoRoot, KYSELY_TABROOM_SCHEMA_REL), "utf8");
const sqlDoc = readFileSync(
  join(repoRoot, "packages/platform/debate-help-docs/dev-docs/database/tabroom-schema.md"),
  "utf8",
);
const schema = parseKyselyTabroomSchema(kysely);

writeFileSync(
  join(repoRoot, "apps/debate-web/lib/database/tabroom-schema.ts"),
  renderTabroomDrizzleSchema(schema),
);
writeFileSync(
  join(repoRoot, "packages/platform/debate-help-docs/dev-docs/database/tabroom-drizzle-schema.md"),
  renderTabroomDrizzleDoc(schema, sqlDoc),
);

console.log(`Wrote ${schema.tables.length} Tabroom Drizzle tables.`);
