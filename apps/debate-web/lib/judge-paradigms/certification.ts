/**
 * @fileoverview Judge certification: grading quiz attempts from
 * `/practice/paradigm#certify` and reading a judge's certification for the
 * judge dialog's Qualifications, over `judge_certifications` in
 * `lib/database/schema.ts`.
 *
 * The app ships no migration for the table; {@link ensureJudgeCertificationTable}
 * creates it once per isolate before the first query (see
 * lib/referrals/ensure-tables.ts for the pattern).
 *
 * @module lib/judge-paradigms/certification
 */

import { and, desc, eq, isNotNull } from "drizzle-orm";
import {
  CERTIFICATION_LABEL,
  CERTIFICATION_VERSION,
  gradeCertification,
  type CertificationAttemptResult,
  type CertificationStatus,
  type SiteCertification,
} from "@debate-ai/tournaments/judge-paradigms/certification";
import { ensureTableColumns } from "@/lib/database/ensure-columns";
import { createMissingSchemaObjects, ensureSchemaOnce, forgetSchemaGuard } from "@/lib/database/schema-guard";
import { judgeCertifications, judgeOwnParadigms } from "@/lib/database/schema";
import type { getDBFromContext } from "@/lib/database/context";

type Db = Awaited<ReturnType<typeof getDBFromContext>>;

export const JUDGE_CERTIFICATIONS_DDL: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS "judge_certifications" (
  "user_id" text PRIMARY KEY NOT NULL REFERENCES "user"("id") ON DELETE cascade,
  "version" integer NOT NULL,
  "score" integer NOT NULL,
  "total" integer NOT NULL,
  "attempts" integer DEFAULT 0 NOT NULL,
  "certified_at" integer,
  "passed_score" integer,
  "passed_total" integer,
  "passed_version" integer,
  "updated_at" integer DEFAULT (unixepoch()) NOT NULL
)`,
];

const GUARD_KEY = "judge-certification-table";

/** Creates the table (and any column added since) once per isolate. */
export function ensureJudgeCertificationTable(db: unknown): Promise<void> {
  return ensureSchemaOnce(GUARD_KEY, async () => {
    await createMissingSchemaObjects(db, JUDGE_CERTIFICATIONS_DDL);
    await ensureTableColumns(db, judgeCertifications);
  });
}

/** Test-only: forget that the table was already created. */
export function resetEnsuredJudgeCertificationTable(): void {
  forgetSchemaGuard(GUARD_KEY);
}

/** The viewer's standing on the quiz; never attempted reads as zero attempts. */
export async function getCertificationStatus(db: Db, userId: string): Promise<CertificationStatus> {
  await ensureJudgeCertificationTable(db);
  const [[row], [own]] = await Promise.all([
    db.select().from(judgeCertifications).where(eq(judgeCertifications.userId, userId)).limit(1),
    db.select({ verified: judgeOwnParadigms.verified }).from(judgeOwnParadigms).where(eq(judgeOwnParadigms.userId, userId)).limit(1),
  ]);
  return {
    passed: Boolean(row?.certifiedAt),
    score: row?.score ?? null,
    total: row?.total ?? null,
    version: row?.version ?? null,
    attempts: row?.attempts ?? 0,
    certifiedAt: row?.certifiedAt ? row.certifiedAt.toISOString() : null,
    shownInPairings: Boolean(row?.certifiedAt && own?.verified),
  };
}

/** Grades and records one attempt. A pass sets `certifiedAt` once; a later fail never clears it. */
export async function submitCertificationAttempt(db: Db, userId: string, answers: Record<string, number>, now = new Date()): Promise<CertificationAttemptResult> {
  await ensureJudgeCertificationTable(db);
  const graded = gradeCertification(answers);
  const [existing] = await db.select().from(judgeCertifications).where(eq(judgeCertifications.userId, userId)).limit(1);
  const newPass = graded.passed && !existing?.certifiedAt;
  const values = {
    version: CERTIFICATION_VERSION,
    score: graded.score,
    total: graded.total,
    attempts: (existing?.attempts ?? 0) + 1,
    updatedAt: now,
    ...(newPass ? { certifiedAt: now, passedScore: graded.score, passedTotal: graded.total, passedVersion: CERTIFICATION_VERSION } : {}),
  };
  await db
    .insert(judgeCertifications)
    .values({ userId, ...values })
    .onConflictDoUpdate({ target: judgeCertifications.userId, set: values });
  return { ...graded, status: await getCertificationStatus(db, userId) };
}

/**
 * The certification of the verified account linked to Tabroom person
 * `personId`, for the judge dialog. `null` when there is none, or when the
 * table can't be read (the dialog still works without it).
 */
export async function siteCertificationFor(db: Db, personId: number): Promise<SiteCertification | null> {
  try {
    await ensureJudgeCertificationTable(db);
    const [row] = await db
      .select({
        certifiedAt: judgeCertifications.certifiedAt,
        score: judgeCertifications.passedScore,
        total: judgeCertifications.passedTotal,
        version: judgeCertifications.passedVersion,
      })
      .from(judgeCertifications)
      .innerJoin(judgeOwnParadigms, eq(judgeOwnParadigms.userId, judgeCertifications.userId))
      .where(and(eq(judgeOwnParadigms.tabroomPersonId, personId), eq(judgeOwnParadigms.verified, true), isNotNull(judgeCertifications.certifiedAt)))
      .orderBy(desc(judgeCertifications.certifiedAt))
      .limit(1);
    if (!row?.certifiedAt) return null;
    const version = row.version ?? CERTIFICATION_VERSION;
    return {
      label: version === CERTIFICATION_VERSION ? CERTIFICATION_LABEL : `${CERTIFICATION_LABEL} (v${version})`,
      score: row.score ?? 0,
      total: row.total ?? 0,
      version,
      certifiedAt: row.certifiedAt.toISOString(),
    };
  } catch {
    return null;
  }
}
