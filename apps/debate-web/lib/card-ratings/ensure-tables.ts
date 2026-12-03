/**
 * @fileoverview Creates the `card_ratings` table on a live D1.
 *
 * The tracked migration `apps/debate-web/migrations/0005_card_ratings.sql`
 * applies the same DDL on deploy; this is the per-isolate safety net for a
 * database that has not been migrated yet.
 *
 * @module lib/card-ratings/ensure-tables
 */
import { createMissingSchemaObjects, ensureSchemaOnce, forgetSchemaGuard } from "@/lib/database/schema-guard";

export const CARD_RATINGS_DDL: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS "card_ratings" (
  "card_key" text NOT NULL,
  "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE cascade,
  "stars" integer NOT NULL,
  "created_at" integer DEFAULT (unixepoch()) NOT NULL,
  "updated_at" integer DEFAULT (unixepoch()) NOT NULL,
  PRIMARY KEY ("card_key", "user_id")
)`,
  `CREATE INDEX IF NOT EXISTS "idx_card_ratings_card" ON "card_ratings" ("card_key")`,
];

const GUARD_KEY = "card-ratings-tables";

/** Creates the card ratings table once per isolate. */
export function ensureCardRatingsTables(db: unknown): Promise<void> {
  return ensureSchemaOnce(GUARD_KEY, async () => {
    await createMissingSchemaObjects(db, CARD_RATINGS_DDL);
  });
}

/** Test-only: forget that the tables were already created. */
export function resetEnsuredCardRatingsTables(): void {
  forgetSchemaGuard(GUARD_KEY);
}
