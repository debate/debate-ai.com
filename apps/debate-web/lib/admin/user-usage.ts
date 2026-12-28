import { and, asc, count, desc, eq, gte, inArray, or, sql, type SQL } from "drizzle-orm";
import type { AnySQLiteColumn, SQLiteTable } from "drizzle-orm/sqlite-core";
import type { getDBFromContext } from "@/lib/database/context";
import { createMissingSchemaObjects, ensureSchemaOnce, forgetSchemaGuard } from "@/lib/database/schema-guard";
import {
  debateChallenges,
  documents,
  practiceChallenges,
  practiceVsAiDebates,
  rebuttalDrills,
  savedDrillSets,
  savedFlows,
  savedJudgeDecisions,
  savedRounds,
  savedSpeechSendLog,
  savedToolRecords,
  savedWordCountRounds,
  session,
  user,
  userSettings,
} from "@/lib/database/schema";

type AdminDB = Awaited<ReturnType<typeof getDBFromContext>>;

/**
 * Every account-linked table that represents a user *doing* something, keyed
 * by the name the admin users table's column uses. Each becomes a correlated
 * `count(*)` subquery rather than a join: joining eight one-to-many tables at
 * once would fan out and multiply every counter by the row counts of the
 * others. A subquery can also be referenced from ORDER BY, so the table can
 * be sorted by any usage column across the whole result set instead of only
 * within the page that happened to be fetched.
 */
type UsageSource =
  | { table: SQLiteTable; userId: AnySQLiteColumn; collection?: never }
  | { table: typeof savedToolRecords; userId: AnySQLiteColumn; collection: string };

const USAGE_SOURCES = {
  docs: { table: documents, userId: documents.userId },
  flows: { table: savedFlows, userId: savedFlows.userId },
  rounds: { table: savedRounds, userId: savedRounds.userId },
  wordCountRounds: { table: savedWordCountRounds, userId: savedWordCountRounds.userId },
  judgeDecisions: { table: savedJudgeDecisions, userId: savedJudgeDecisions.userId },
  speeches: { table: savedSpeechSendLog, userId: savedSpeechSendLog.userId },
  practiceRounds: { table: practiceVsAiDebates, userId: practiceVsAiDebates.userId },
  drills: { table: savedDrillSets, userId: savedDrillSets.userId },
  videosWatched: {
    table: savedToolRecords,
    userId: savedToolRecords.userId,
    collection: "debateVideoWatchHistory",
  },
} as const satisfies Record<string, UsageSource>;

export type UsageKey = keyof typeof USAGE_SOURCES;

export const USAGE_KEYS = Object.keys(USAGE_SOURCES) as UsageKey[];

/**
 * Renders a column as `"table"."column"`. Interpolating a column directly
 * emits it unqualified, which silently binds to the wrong table inside a
 * correlated subquery: `${user.id}` becomes a bare `"id"`, and every table
 * counted below has an `id` column of its own, so the subquery would compare
 * `documents.user_id = documents.id` and count zero rows for everyone.
 */
const qualified = (table: SQLiteTable, column: AnySQLiteColumn) =>
  sql`${table}.${sql.identifier(column.name)}`;

const countForUser = (source: UsageSource) => {
  const where = source.collection
    ? sql`${qualified(source.table, source.userId)} = ${qualified(user, user.id)} and ${sql.identifier("collection")} = ${source.collection}`
    : sql`${qualified(source.table, source.userId)} = ${qualified(user, user.id)}`;
  return sql<number>`(select count(*) from ${source.table} where ${where})`.mapWith(Number);
};

const usageExpressions = Object.fromEntries(
  USAGE_KEYS.map((key) => [key, countForUser(USAGE_SOURCES[key])]),
) as Record<UsageKey, SQL<number>>;

/** Sessions are logins rather than saved work, so they sit outside `total`. */
const sessionsExpression = countForUser({ table: session, userId: session.userId } as UsageSource);

/** One number for "how much has this account actually been used". */
const totalExpression = sql<number>`(${sql.join(
  USAGE_KEYS.map((key) => usageExpressions[key]),
  sql` + `,
)})`.mapWith(Number);

/**
 * Newest session touch — the last sign-in or session refresh. Timestamps are
 * stored as unix seconds (drizzle `mode: "timestamp"`), and raw SQL bypasses
 * drizzle's Date mapping, so callers convert the seconds themselves.
 */
const lastActiveExpression = sql<number | null>`(select max(${qualified(
  session,
  session.updatedAt,
)}) from ${session} where ${qualified(session, session.userId)} = ${qualified(user, user.id)})`;

const SORT_EXPRESSIONS: Record<string, SQL | AnySQLiteColumn> = {
  name: user.name,
  email: user.email,
  joined: user.createdAt,
  lastActive: lastActiveExpression,
  sessions: sessionsExpression,
  total: totalExpression,
  colorTheme: userSettings.colorTheme,
  themeMode: userSettings.themeMode,
  fontFamily: userSettings.fontFamily,
  ...usageExpressions,
};

export const DEFAULT_SORT = "joined";

export interface UserUsageQuery {
  page: number;
  limit: number;
  search?: string;
  hideAnonymous?: boolean;
  sort?: string;
  dir?: "asc" | "desc";
}

/** Narrows the directory to what the admin typed and toggled. */
function buildFilter({ search, hideAnonymous }: Pick<UserUsageQuery, "search" | "hideAnonymous">) {
  const conditions = [];
  if (search) {
    const pattern = `%${search.replace(/[\\%_]/g, "\\$&")}%`;
    conditions.push(
      or(sql`${user.name} LIKE ${pattern} ESCAPE '\\'`, sql`${user.email} LIKE ${pattern} ESCAPE '\\'`),
    );
  }
  if (hideAnonymous) conditions.push(eq(user.isAnonymous, false));
  return conditions.length ? and(...conditions) : undefined;
}

/**
 * One page of accounts with a usage counter per feature, plus how many
 * accounts the filter matched in total (for the pager).
 */
export async function loadUserUsagePage(db: AdminDB, options: UserUsageQuery) {
  const where = buildFilter(options);
  const sortExpression = SORT_EXPRESSIONS[options.sort ?? ""] ?? SORT_EXPRESSIONS[DEFAULT_SORT];
  const direction = options.dir === "asc" ? asc : desc;

  const [rows, [matched]] = await Promise.all([
    db
      .select({
        id: user.id,
        name: user.name,
        email: user.email,
        image: user.image,
        emailVerified: user.emailVerified,
        isAnonymous: user.isAnonymous,
        createdAt: user.createdAt,
        lastActiveSeconds: lastActiveExpression,
        sessions: sessionsExpression,
        total: totalExpression,
        colorTheme: userSettings.colorTheme,
        themeMode: userSettings.themeMode,
        fontFamily: userSettings.fontFamily,
        ...usageExpressions,
      })
      .from(user)
      .leftJoin(userSettings, eq(userSettings.userId, user.id))
      .where(where)
      // `user.id` breaks ties so pagination stays stable when many rows share
      // a sort value — every usage counter is 0 for a brand-new account.
      .orderBy(direction(sortExpression), desc(user.id))
      .limit(options.limit)
      .offset((options.page - 1) * options.limit),
    db.select({ value: count() }).from(user).where(where),
  ]);

  return {
    users: rows.map(({ lastActiveSeconds, ...row }: (typeof rows)[number]) => ({
      ...row,
      lastActiveAt: lastActiveSeconds ? new Date(lastActiveSeconds * 1000).toISOString() : null,
    })),
    matchedUsers: matched?.value ?? 0,
  };
}

/**
 * Full usage profile for a single account — the same column set and correlated
 * subqueries that `loadUserUsagePage` computes, narrowed to one user. Used by the
 * admin user detail view.
 */
export async function loadUserUsage(db: AdminDB, id: string) {
  const [row] = await db
    .select({
      id: user.id,
      name: user.name,
      email: user.email,
      image: user.image,
      emailVerified: user.emailVerified,
      isAnonymous: user.isAnonymous,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
      lastActiveSeconds: lastActiveExpression,
      sessions: sessionsExpression,
      total: totalExpression,
      colorTheme: userSettings.colorTheme,
      themeMode: userSettings.themeMode,
      fontFamily: userSettings.fontFamily,
      ...usageExpressions,
    })
    .from(user)
    .leftJoin(userSettings, eq(userSettings.userId, user.id))
    .where(eq(user.id, id))
    .limit(1);

  if (!row) return null;

  const { lastActiveSeconds, ...rest } = row;
  return {
    ...rest,
    lastActiveAt: lastActiveSeconds ? new Date(lastActiveSeconds * 1000).toISOString() : null,
  };
}

/** Trailing 30-day window for monthly active users (matches overview estimates). */
export const MONTHLY_ACTIVE_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

const ACTIVE_CHALLENGE_STATUSES = ["active", "judging", "complete"] as const;
const ACTIVE_REBUTTAL_DRILL_STATUSES = ["waiting", "writing", "judging", "complete"] as const;

const SESSION_METRICS_INDEX_DDL: readonly string[] = [
  `CREATE INDEX IF NOT EXISTS "idx_session_updated_at_user_id" ON "session" ("updated_at", "user_id")`,
  `CREATE INDEX IF NOT EXISTS "idx_session_user_id_updated_at" ON "session" ("user_id", "updated_at")`,
];

const DEBATE_CHALLENGES_METRICS_INDEX_DDL: readonly string[] = [
  `CREATE INDEX IF NOT EXISTS "idx_debate_challenges_opponent_kind_status" ON "debate_challenges" ("opponent_kind", "status")`,
];

const METRICS_INDEX_GUARD = "admin-metrics-indexes";

function isMissingTableError(error: unknown): boolean {
  const text = `${String((error as Error)?.message ?? "")} ${String((error as { cause?: unknown })?.cause ?? "")}`;
  return /no such table/i.test(text);
}

/**
 * Ensures the covering indexes used by admin summary queries exist on live D1
 * databases that predate their addition to `schema.ts`. Costs one
 * `sqlite_master` read per isolate when already present.
 */
async function ensureAdminMetricsIndexes(db: AdminDB): Promise<void> {
  const raw = db as unknown as { all?: unknown; run?: unknown };
  if (typeof raw.all !== "function" || typeof raw.run !== "function") return;
  await ensureSchemaOnce(METRICS_INDEX_GUARD, async () => {
    await createMissingSchemaObjects(db, SESSION_METRICS_INDEX_DDL);
    try {
      await createMissingSchemaObjects(db, DEBATE_CHALLENGES_METRICS_INDEX_DDL);
    } catch (error) {
      if (!isMissingTableError(error)) throw error;
    }
  });
}

/** Test-only: reset the isolate guard for admin metrics indexes. */
export function resetAdminMetricsIndexesGuard(): void {
  forgetSchemaGuard(METRICS_INDEX_GUARD);
}

async function countOrZeroIfMissingTable(
  query: () => Promise<Array<{ value: number }>>,
): Promise<number> {
  try {
    const [row] = await query();
    return Number(row?.value ?? 0);
  } catch (error) {
    if (isMissingTableError(error)) return 0;
    throw error;
  }
}

/**
 * Site-wide row counts for the summary strip above the table. These
 * deliberately ignore the search and filter, so the headline numbers stay a
 * stable reference while an admin narrows the table underneath them.
 */
export async function loadSiteUsageTotals(db: AdminDB, now = new Date()) {
  await ensureAdminMetricsIndexes(db);

  const regularSources: Array<[string, SQLiteTable]> = [
    ["users", user],
    ...USAGE_KEYS.filter((k) => k !== "videosWatched").map(
      (key) => [key, USAGE_SOURCES[key].table] as [string, SQLiteTable],
    ),
  ];

  const monthlyActiveCutoff = new Date(now.getTime() - MONTHLY_ACTIVE_WINDOW_MS);

  const [
    counts,
    [videosWatchedRow],
    [monthlyActiveRow],
    aiOnlineChallenges,
    humanPartnerRounds,
    humanOnlineChallenges,
    videoRebuttalRedos,
  ] = await Promise.all([
    Promise.all(
      regularSources.map(async ([, table]) => {
        const [row] = await db.select({ value: count() }).from(table);
        return row?.value ?? 0;
      }),
    ),
    db
      .select({ value: count() })
      .from(savedToolRecords)
      .where(eq(savedToolRecords.collection, "debateVideoWatchHistory")),
    db
      .select({ value: sql<number>`count(distinct ${session.userId})`.mapWith(Number) })
      .from(session)
      .where(gte(session.updatedAt, monthlyActiveCutoff)),
    countOrZeroIfMissingTable(() =>
      db
        .select({ value: count() })
        .from(debateChallenges)
        .where(
          and(
            eq(debateChallenges.opponentKind, "ai"),
            inArray(debateChallenges.status, [...ACTIVE_CHALLENGE_STATUSES]),
          ),
        ),
    ),
    countOrZeroIfMissingTable(() =>
      db
        .select({ value: count() })
        .from(practiceChallenges)
        .where(eq(practiceChallenges.status, "accepted")),
    ),
    countOrZeroIfMissingTable(() =>
      db
        .select({ value: count() })
        .from(debateChallenges)
        .where(
          and(
            eq(debateChallenges.opponentKind, "user"),
            inArray(debateChallenges.status, [...ACTIVE_CHALLENGE_STATUSES]),
          ),
        ),
    ),
    countOrZeroIfMissingTable(() =>
      db
        .select({ value: count() })
        .from(rebuttalDrills)
        .where(inArray(rebuttalDrills.status, [...ACTIVE_REBUTTAL_DRILL_STATUSES])),
    ),
  ]);

  const videosWatched = videosWatchedRow?.value ?? 0;
  const monthlyActiveUsers = Number(monthlyActiveRow?.value ?? 0);

  const totals = Object.fromEntries(
    regularSources.map(([key], index) => [key, counts[index]]),
  ) as Record<"users" | Exclude<UsageKey, "videosWatched">, number>;

  const practiceRoundsVsAi = (totals.practiceRounds ?? 0) + aiOnlineChallenges;
  const practiceRoundsVsHumans = humanPartnerRounds + humanOnlineChallenges;

  return {
    ...totals,
    monthlyActiveUsers,
    practiceRoundsVsAi,
    practiceRoundsVsHumans,
    videoRebuttalRedos,
    videosWatched,
    activity:
      USAGE_KEYS.filter((k) => k !== "videosWatched").reduce(
        (sum, key) => sum + (totals[key] ?? 0),
        0,
      ) + videosWatched,
  };
}
