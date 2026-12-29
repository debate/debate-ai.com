/**
 * @fileoverview Plan tiers end to end against a real in-memory SQLite
 * database with the schema's tables: tier resolution, daily usage
 * metering, and the Research Team roster / assignment limits.
 */
import { createClient } from "@libsql/client"
import { drizzle } from "drizzle-orm/libsql"
import { beforeEach, describe, expect, it, vi } from "vite-plus/test"
import * as schema from "../../database/schema"
import { describeLimits, limitsFor, tierForPlan, TIER_LIMITS } from "@debate-ai/webview/lib/stripe/limits"
import { addStudent, assignmentsForStudent, createAssignment, listStudents, requireTeamTier, TeamError } from "../team"
import { consumeDailyUsage, getDailyUsage, getMeteredPlan, getUserTier, limitMessage, refusedUseResponse } from "../usage"

/**
 * The tables these helpers touch, as `drizzle-kit generate` emits them from
 * `lib/database/schema.ts` (migrations are generated, not committed).
 */
const TABLES = `
CREATE TABLE stripe_subscriptions (
	subscription_id text PRIMARY KEY NOT NULL,
	user_id text,
	customer_id text,
	email text,
	price_id text,
	plan text,
	status text,
	current_period_end integer,
	cancel_at_period_end integer DEFAULT false NOT NULL,
	created_at integer DEFAULT (unixepoch()) NOT NULL,
	updated_at integer DEFAULT (unixepoch()) NOT NULL
);
--> statement-breakpoint
CREATE TABLE usage_counters (
	subject text NOT NULL,
	metric text NOT NULL,
	day text NOT NULL,
	count integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(subject, metric, day)
);
--> statement-breakpoint
CREATE TABLE team_students (
	owner_user_id text NOT NULL,
	student_email text NOT NULL,
	created_at integer DEFAULT (unixepoch()) NOT NULL,
	PRIMARY KEY(owner_user_id, student_email),
	FOREIGN KEY (owner_user_id) REFERENCES user(id) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX idx_team_students_email ON team_students (student_email);
--> statement-breakpoint
CREATE TABLE team_assignments (
	id integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	owner_user_id text NOT NULL,
	kind text NOT NULL,
	title text NOT NULL,
	body text DEFAULT '' NOT NULL,
	student_emails text,
	due_at integer,
	created_at integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (owner_user_id) REFERENCES user(id) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX idx_team_assignments_owner ON team_assignments (owner_user_id);
`

async function freshDb() {
  const client = createClient({ url: ":memory:" })
  await client.execute(`CREATE TABLE user (id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE)`)
  await client.execute(`INSERT INTO user VALUES ('coach', 'Coach Kim', 'coach@example.com'), ('pro', 'Pro', 'pro@example.com')`)
  for (const statement of TABLES.split("--> statement-breakpoint")) await client.execute(statement)
  await client.execute(
    `INSERT INTO stripe_subscriptions (subscription_id, user_id, plan, status) VALUES
     ('sub_team', 'coach', 'research-team', 'active'), ('sub_pro', 'pro', 'pro-vip', 'active')`,
  )
  return drizzle(client, { schema })
}

/** Leaves the billing table in place but unreadable, which is a fault and not a missing migration. */
async function breakSubscriptions(db: Awaited<ReturnType<typeof freshDb>>) {
  await db.$client.execute("DROP TABLE stripe_subscriptions")
  await db.$client.execute("CREATE TABLE stripe_subscriptions (unrelated text)")
}

describe("tier limits", () => {
  it("maps plans to tiers, keeping paying subscribers on an unlisted price at Pro", () => {
    expect(tierForPlan(null)).toBe("free")
    expect(tierForPlan("research-team")).toBe("research-team")
    expect(tierForPlan("unknown")).toBe("pro-vip")
  })

  it("raises every limit from free to Pro, and only Research Team gets a 10-student roster", () => {
    const free = TIER_LIMITS.free
    const pro = TIER_LIMITS["pro-vip"]
    expect(pro.llmRequestsPerDay!).toBeGreaterThan(free.llmRequestsPerDay!)
    expect(pro.cardSearchesPerDay!).toBeGreaterThan(free.cardSearchesPerDay!)
    expect(pro.cardSearchResults).toBeGreaterThan(free.cardSearchResults)
    expect(pro.teamStudents).toBe(0)
    expect(TIER_LIMITS["research-team"].teamStudents).toBe(10)
  })

  it("describes limits for the plan picker", () => {
    expect(describeLimits(limitsFor("pro-vip"))).toContain("200 AI requests / day")
    expect(describeLimits(limitsFor("research-team"))).toContain("Unlimited card searches")
    expect(describeLimits(limitsFor("research-team"))).toContain("Team roster of up to 10 students")
    expect(describeLimits(limitsFor("research-team"))).toContain("Team management for students and permissions")
    expect(describeLimits(limitsFor("research-team"))).toContain(
      "More practice drills — up to 200 assigned to your students",
    )
  })
})

describe("usage metering", () => {
  let db: Awaited<ReturnType<typeof freshDb>>
  beforeEach(async () => {
    db = await freshDb()
  })

  it("resolves each account's tier", async () => {
    expect(await getUserTier(db, "coach")).toBe("research-team")
    expect(await getUserTier(db, "pro")).toBe("pro-vip")
    expect(await getUserTier(db, "nobody")).toBe("free")
    expect(await getUserTier(db, null)).toBe("free")
  })

  it("throws rather than answering free when a subscription can't be read", async () => {
    await breakSubscriptions(db)
    await expect(getUserTier(db, "coach")).rejects.toThrow()
    expect(await getUserTier(db, null)).toBe("free")
  })

  it("answers free while the billing table hasn't been migrated", async () => {
    await db.$client.execute("DROP TABLE stripe_subscriptions")
    expect(await getUserTier(db, "coach")).toBe("free")
    expect(await getMeteredPlan(db, "coach")).toEqual({ tier: "free", known: true })
  })

  it("marks a metered plan unknown when it can't be read", async () => {
    expect(await getMeteredPlan(db, "pro")).toEqual({ tier: "pro-vip", known: true })
    vi.spyOn(console, "warn").mockImplementation(() => {})
    await breakSubscriptions(db)
    expect(await getMeteredPlan(db, "pro")).toEqual({ tier: "free", known: false })
  })

  it("answers a refused use with the plan limit, or busy when the plan is unknown", async () => {
    const check = { allowed: false, used: 50, limit: 50 }
    const limited = refusedUseResponse("cardSearches", check, { tier: "free", known: true }, { results: [] })
    expect(limited.status).toBe(429)
    expect(limited.headers.get("x-plan-limit")).toBe("cardSearches")
    expect(await limited.json()).toMatchObject({ results: [], limit: 50, tier: "free" })

    const unknown = refusedUseResponse("cardSearches", check, { tier: "free", known: false }, { results: [] })
    expect(unknown.status).toBe(503)
    expect(unknown.headers.get("x-plan-limit")).toBeNull()
    expect(unknown.headers.get("Retry-After")).toBe("5")
    const body = await unknown.json()
    expect(body).toMatchObject({ results: [], busy: true })
    expect(body).not.toHaveProperty("tier")
  })

  it("refuses the use past the daily limit without counting it, and resets the next day", async () => {
    const limits = { ...limitsFor("free"), llmRequestsPerDay: 2 }
    const day1 = new Date("2026-09-26T12:00:00Z")
    expect((await consumeDailyUsage(db, "u", "llmRequests", limits, day1)).allowed).toBe(true)
    expect((await consumeDailyUsage(db, "u", "llmRequests", limits, day1)).allowed).toBe(true)
    expect(await consumeDailyUsage(db, "u", "llmRequests", limits, day1)).toEqual({ allowed: false, used: 2, limit: 2 })
    expect((await getDailyUsage(db, "u", day1)).llmRequests).toBe(2)
    expect((await consumeDailyUsage(db, "u", "llmRequests", limits, new Date("2026-09-27T00:01:00Z"))).allowed).toBe(true)
  })

  it("points an AI limit at the user's own key, but not a search limit", () => {
    const check = { allowed: false, used: 10, limit: 10 }
    const ai = limitMessage("llmRequests", check, "free")
    expect(ai).toContain("You've used all 10 of today's AI requests on your plan.")
    expect(ai).toContain("your own OpenRouter key")
    expect(limitMessage("cardAiAnalyses", check, "free")).toContain("your own OpenRouter key")
    expect(limitMessage("cardSearches", check, "free")).not.toContain("OpenRouter")
  })

  it("counts but never refuses an unlimited metric", async () => {
    const limits = limitsFor("research-team")
    for (let i = 0; i < 3; i++) await consumeDailyUsage(db, "coach", "cardSearches", limits)
    expect((await getDailyUsage(db, "coach")).cardSearches).toBe(3)
  })
})

describe("research team", () => {
  let db: Awaited<ReturnType<typeof freshDb>>
  beforeEach(async () => {
    db = await freshDb()
  })

  it("refuses team tools on the Pro plan", async () => {
    await expect(requireTeamTier(db, "pro")).rejects.toBeInstanceOf(TeamError)
  })

  it("caps the roster at 10 students", async () => {
    for (let i = 0; i < 10; i++) await addStudent(db, "coach", "research-team", `Student${i}@Example.com`)
    expect(await listStudents(db, "coach")).toHaveLength(10)
    expect((await listStudents(db, "coach"))[0]).toBe("student0@example.com")
    await expect(addStudent(db, "coach", "research-team", "one-more@example.com")).rejects.toMatchObject({ status: 409 })
  })

  it("assigns lesson plans and drills to all students or to chosen ones", async () => {
    await addStudent(db, "coach", "research-team", "a@example.com")
    await addStudent(db, "coach", "research-team", "b@example.com")
    await createAssignment(db, "coach", "research-team", { kind: "lesson-plan", title: "Critique basics" })
    await createAssignment(db, "coach", "research-team", {
      kind: "practice-drill",
      title: "Speed drill",
      studentEmails: ["B@example.com"],
      dueAt: "2026-10-01",
    })
    await expect(
      createAssignment(db, "coach", "research-team", { kind: "practice-drill", title: "x", studentEmails: ["c@example.com"] }),
    ).rejects.toMatchObject({ status: 400 })

    expect((await assignmentsForStudent(db, "a@example.com")).map((a) => a.title)).toEqual(["Critique basics"])
    const forB = await assignmentsForStudent(db, "b@example.com")
    expect(forB.map((a) => a.title).sort()).toEqual(["Critique basics", "Speed drill"])
    expect(forB[0].coachName).toBe("Coach Kim")
  })

  it("enforces the plan's assignment limit", async () => {
    await addStudent(db, "coach", "research-team", "a@example.com")
    const max = limitsFor("research-team").lessonPlans
    for (let i = 0; i < max; i++) {
      await createAssignment(db, "coach", "research-team", { kind: "lesson-plan", title: `Lesson ${i}` })
    }
    await expect(
      createAssignment(db, "coach", "research-team", { kind: "lesson-plan", title: "Too many" }),
    ).rejects.toMatchObject({ status: 409 })
  })

  it("reports a coach's plan it can't read instead of refusing the coach or hiding their assignments", async () => {
    await addStudent(db, "coach", "research-team", "a@example.com")
    await createAssignment(db, "coach", "research-team", { kind: "lesson-plan", title: "Lesson" })
    await breakSubscriptions(db)
    const refusal = await requireTeamTier(db, "coach").catch((error: unknown) => error)
    expect(refusal).toBeInstanceOf(Error)
    expect(refusal).not.toBeInstanceOf(TeamError)
    await expect(assignmentsForStudent(db, "a@example.com")).rejects.toThrow()
  })

  it("hides assignments once the coach's plan lapses", async () => {
    await addStudent(db, "coach", "research-team", "a@example.com")
    await createAssignment(db, "coach", "research-team", { kind: "lesson-plan", title: "Lesson" })
    await db.$client.execute(`UPDATE stripe_subscriptions SET status = 'canceled' WHERE subscription_id = 'sub_team'`)
    expect(await assignmentsForStudent(db, "a@example.com")).toEqual([])
  })
})
