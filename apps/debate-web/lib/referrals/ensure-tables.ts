/**
 * @fileoverview Creates the referral-program tables on a live D1.
 *
 * The app ships no migrations folder (see lib/database/ensure-columns.ts), so
 * `/api/referrals` and the Stripe webhook run this once per isolate before
 * their first query. Every statement is idempotent. The DDL matches
 * `referralCodes` and `referrals` in lib/database/schema.ts.
 *
 * @module lib/referrals/ensure-tables
 */
import { ensureTableColumns } from "@/lib/database/ensure-columns";
import { createMissingSchemaObjects, ensureSchemaOnce, forgetSchemaGuard } from "@/lib/database/schema-guard";
import { referralCodes, referrals } from "@/lib/database/schema";

export const REFERRALS_DDL: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS "referral_codes" (
  "user_id" text PRIMARY KEY NOT NULL REFERENCES "user"("id") ON DELETE cascade,
  "code" text NOT NULL,
  "created_at" integer DEFAULT (unixepoch()) NOT NULL
)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "idx_referral_codes_code" ON "referral_codes" ("code")`,
  `CREATE TABLE IF NOT EXISTS "referrals" (
  "id" text PRIMARY KEY NOT NULL,
  "referrer_user_id" text NOT NULL REFERENCES "user"("id") ON DELETE cascade,
  "referee_user_id" text NOT NULL REFERENCES "user"("id") ON DELETE cascade,
  "code" text NOT NULL,
  "status" text DEFAULT 'pending' NOT NULL,
  "created_at" integer DEFAULT (unixepoch()) NOT NULL,
  "rewarded_at" integer
)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "idx_referrals_referee" ON "referrals" ("referee_user_id")`,
  `CREATE INDEX IF NOT EXISTS "idx_referrals_referrer" ON "referrals" ("referrer_user_id", "status")`,
];

const GUARD_KEY = "referral-tables";

/** Creates the tables (and any column added since) once per isolate. */
export function ensureReferralTables(db: unknown): Promise<void> {
  return ensureSchemaOnce(GUARD_KEY, async () => {
    await createMissingSchemaObjects(db, REFERRALS_DDL);
    for (const table of [referralCodes, referrals]) await ensureTableColumns(db, table);
  });
}

/** Test-only: forget that the tables were already created. */
export function resetEnsuredReferralTables(): void {
  forgetSchemaGuard(GUARD_KEY);
}
