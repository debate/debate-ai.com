/**
 * @fileoverview Test helpers for a database built from `schema.ts`.
 *
 * Implementation lives in {@link ../schema-bootstrap} so migrate-d1 can share
 * the same CREATE set without importing from `__tests__/`.
 */
export {
  SCHEMA_BOOTSTRAP_BATCH,
  applySchema,
  formatSchemaBootstrapBatches,
  freshSchemaClient,
  freshSchemaDb,
  schemaBootstrapSteps,
  schemaStatements,
} from "../schema-bootstrap";
