/**
 * @fileoverview Exercises the gamification persistence this store adds to
 * `user_settings` — the "computed but not persisted" gap tracked in
 * packages/platform/debate-help-docs/content/docs/features/rounds#practice-vs-ai.mdx's Known
 * gaps, against a real in-memory SQLite database (same approach as
 * lib/admin/__tests__/debate-card-import.test.ts).
 */
import { createClient } from "@libsql/client"
import { drizzle } from "drizzle-orm/libsql"
import { eq } from "drizzle-orm"
import { beforeEach, describe, expect, it, vi } from "vite-plus/test"
import * as schema from "../../database/schema"
import { practiceVsAiDebates, userSettings } from "../../database/schema"

const getDBFromContext = vi.fn()
vi.mock("../../database/context", () => ({
  getDBFromContext: () => getDBFromContext(),
  getCorpusDBFromContext: () => getDBFromContext(),
}))

const { createPracticeVsAiStore, dropMissingSavedDocs, formatDebateCursor, parseDebateCursor } = await import("../store")
const { InvalidDebateCursorError } = await import("@debate-ai/practice-vs-ai")

/** A fresh in-memory database with just the columns this store touches. */
async function freshDb() {
  const client = createClient({ url: ":memory:" })
  await client.execute(`CREATE TABLE user (id TEXT PRIMARY KEY)`)
  // Every `user_settings` column, matching schema.ts, since a plain
  // `db.insert(userSettings).values(...)` lists every declared column
  // (nulls for the ones this store doesn't set) regardless of which columns
  // the test cares about.
  await client.execute(`
    CREATE TABLE user_settings (
      user_id TEXT PRIMARY KEY REFERENCES user(id) ON DELETE CASCADE,
      debate_style INTEGER,
      font_size INTEGER,
      color_theme TEXT,
      theme_mode TEXT,
      favorite_tools TEXT,
      recent_tools TEXT,
      editor_preferences TEXT,
      flow_editor_settings TEXT,
      flow_auto_save TEXT,
      font_family TEXT,
      news_read TEXT,
      news_liked TEXT,
      word_limit_presets TEXT,
      outline_filter_presets TEXT,
      saved_argument_collections TEXT,
      research_progress_goal TEXT,
      quest_streak_sync TEXT,
      qualification_points_table TEXT,
      qualification_cutoff TEXT,
      brainstorm_session_timer TEXT,
      practice_vs_ai_score INTEGER,
      practice_vs_ai_badges TEXT,
      practice_vs_ai_last_played_day_key TEXT,
      practice_vs_ai_current_streak INTEGER,
      my_team_profile TEXT,
      my_ranked_teams TEXT,
      registered_team_name TEXT,
      welcome_dismissed_at INTEGER,
      recording_privacy TEXT,
      push_notifications_enabled INTEGER,
      notification_preferences TEXT,
      created_at INTEGER NOT NULL DEFAULT (unixepoch()),
      updated_at INTEGER NOT NULL DEFAULT (unixepoch())
    )
  `)
  await client.execute(`
    CREATE TABLE practice_vs_ai_debates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
      email TEXT NOT NULL DEFAULT '',
      bot_name TEXT NOT NULL DEFAULT '',
      topic TEXT NOT NULL DEFAULT '',
      outcome TEXT NOT NULL DEFAULT '',
      result TEXT NOT NULL DEFAULT 'pending',
      data TEXT NOT NULL,
      created_at INTEGER NOT NULL DEFAULT (unixepoch()),
      updated_at INTEGER NOT NULL DEFAULT (unixepoch())
    )
  `)
  await client.execute(`INSERT INTO user (id) VALUES ('user-1')`)
  await client.execute(`INSERT INTO user (id) VALUES ('user-2')`)
  return drizzle(client, { schema })
}

describe("createPracticeVsAiStore gamification", () => {
  let db: Awaited<ReturnType<typeof freshDb>>

  beforeEach(async () => {
    db = await freshDb()
    getDBFromContext.mockResolvedValue(db)
  })

  it("reports a zeroed profile with no persisted streak when no row exists yet", async () => {
    const store = createPracticeVsAiStore("user-1")
    const profile = await store.getGamificationProfile!("user-1")
    expect(profile).toEqual({ score: 0, badges: [], currentStreak: 0 })
  })

  it("persists a win's score and badges, creating the row on first award", async () => {
    const store = createPracticeVsAiStore("user-1")
    const award = await store.applyGamificationAward!("user-1", {
      debateType: "user_vs_bot",
      topic: "Topic",
      result: "win",
    })
    expect(award).toEqual({ points: 50, action: "debate_win", badgesAwarded: ["FirstWin", "Novice"], newScore: 50 })

    const profile = await store.getGamificationProfile!("user-1")
    expect(profile).toEqual({ score: 50, badges: ["FirstWin", "Novice"], currentStreak: 1 })
  })

  it("accumulates score and badges across rounds instead of overwriting them", async () => {
    const store = createPracticeVsAiStore("user-1")
    await store.applyGamificationAward!("user-1", { debateType: "user_vs_bot", topic: "Topic", result: "win" })
    // Nine more wins (450 more points) crosses the 500-point FactMaster threshold.
    for (let i = 0; i < 9; i++) {
      await store.applyGamificationAward!("user-1", { debateType: "user_vs_bot", topic: "Topic", result: "win" })
    }

    const profile = await store.getGamificationProfile!("user-1")
    expect(profile?.score).toBe(500)
    expect(profile?.badges.sort()).toEqual(["FactMaster", "FirstWin", "Novice"])
  })

  it("never duplicates a badge already on the row", async () => {
    const store = createPracticeVsAiStore("user-1")
    await store.applyGamificationAward!("user-1", { debateType: "user_vs_bot", topic: "Topic", result: "win" })
    await store.applyGamificationAward!("user-1", { debateType: "user_vs_bot", topic: "Topic", result: "win" })

    const [row] = await db.select().from(userSettings).where(eq(userSettings.userId, "user-1"))
    expect(JSON.parse(row.practiceVsAiBadges ?? "[]").sort()).toEqual(["FirstWin", "Novice"])
  })

  it("does not touch another user's row", async () => {
    const storeOne = createPracticeVsAiStore("user-1")
    const storeTwo = createPracticeVsAiStore("user-2")

    await storeOne.applyGamificationAward!("user-1", { debateType: "user_vs_bot", topic: "Topic", result: "win" })

    expect(await storeTwo.getGamificationProfile!("user-2")).toEqual({
      score: 0,
      badges: [],
      currentStreak: 0,
    })
  })

  it("keeps both rounds' points even when a stale profile was read before either finished (the lost-update race this closes)", async () => {
    const store = createPracticeVsAiStore("user-1")

    // The historical bug: a caller (the AI-judging round handler) reads the
    // starting profile, then — separated by a slow judging call — computes
    // and persists an award from that now-stale snapshot. Reading the
    // profile here and never handing it back to `applyGamificationAward`
    // proves the new signature makes that vector impossible: there is no
    // parameter left for a caller to pass a precomputed/stale award through.
    const staleProfile = await store.getGamificationProfile!("user-1")
    expect(staleProfile?.score).toBe(0)

    await store.applyGamificationAward!("user-1", { debateType: "user_vs_bot", topic: "Round A", result: "win" })
    await store.applyGamificationAward!("user-1", { debateType: "user_vs_bot", topic: "Round B", result: "loss" })

    // Round B's write re-reads the row fresh (score 50 from Round A), not
    // the `staleProfile` snapshot from before either round finished — so
    // both awards land instead of Round B's clobbering Round A's.
    const profile = await store.getGamificationProfile!("user-1")
    expect(profile?.score).toBe(60)
  })

  it("extends the streak one day at a time and awards Streak5 on the fifth consecutive day", async () => {
    vi.useFakeTimers()
    const store = createPracticeVsAiStore("user-1")
    const day = (n: number) => new Date(Date.UTC(2026, 0, n, 12, 0, 0))

    for (let n = 1; n <= 4; n++) {
      vi.setSystemTime(day(n))
      const award = await store.applyGamificationAward!("user-1", {
        debateType: "user_vs_bot",
        topic: "Topic",
        result: "loss",
      })
      expect(award.badgesAwarded).not.toContain("Streak5")
    }

    vi.setSystemTime(day(5))
    const fifthDayAward = await store.applyGamificationAward!("user-1", {
      debateType: "user_vs_bot",
      topic: "Topic",
      result: "loss",
    })
    expect(fifthDayAward.badgesAwarded).toContain("Streak5")

    vi.setSystemTime(day(5))
    const profile = await store.getGamificationProfile!("user-1")
    expect(profile?.currentStreak).toBe(5)
    vi.useRealTimers()
  })

  it("does not advance the streak for a second round the same day", async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(Date.UTC(2026, 0, 1, 9, 0, 0)))
    const store = createPracticeVsAiStore("user-1")
    await store.applyGamificationAward!("user-1", { debateType: "user_vs_bot", topic: "Topic", result: "loss" })

    vi.setSystemTime(new Date(Date.UTC(2026, 0, 1, 21, 0, 0)))
    await store.applyGamificationAward!("user-1", { debateType: "user_vs_bot", topic: "Topic", result: "loss" })

    const profile = await store.getGamificationProfile!("user-1")
    expect(profile?.currentStreak).toBe(1)
    vi.useRealTimers()
  })

  it("resets the streak to 1 after a missed day", async () => {
    vi.useFakeTimers()
    const store = createPracticeVsAiStore("user-1")
    vi.setSystemTime(new Date(Date.UTC(2026, 0, 1, 12, 0, 0)))
    await store.applyGamificationAward!("user-1", { debateType: "user_vs_bot", topic: "Topic", result: "loss" })

    // Skips Jan 2 entirely — the streak should restart rather than extend.
    vi.setSystemTime(new Date(Date.UTC(2026, 0, 3, 12, 0, 0)))
    await store.applyGamificationAward!("user-1", { debateType: "user_vs_bot", topic: "Topic", result: "loss" })

    const profile = await store.getGamificationProfile!("user-1")
    expect(profile?.currentStreak).toBe(1)
    vi.useRealTimers()
  })

  it("reports the streak as lapsed (0) once a day has passed with no new round, without resetting the stored value", async () => {
    vi.useFakeTimers()
    const store = createPracticeVsAiStore("user-1")
    vi.setSystemTime(new Date(Date.UTC(2026, 0, 1, 12, 0, 0)))
    await store.applyGamificationAward!("user-1", { debateType: "user_vs_bot", topic: "Topic", result: "loss" })

    // Two days later, with no round played in between: the streak reads as
    // broken, but a round played "today" would still resume from scratch
    // rather than from some in-between stale value.
    vi.setSystemTime(new Date(Date.UTC(2026, 0, 3, 12, 0, 0)))
    const profile = await store.getGamificationProfile!("user-1")
    expect(profile?.currentStreak).toBe(0)
    vi.useRealTimers()
  })

  /**
   * Run `other` after an award has read the profile and before it writes, for
   * the first `times` reads. Returns how many reads the award made.
   */
  function interleaveAward(other: () => Promise<unknown>, times = 1) {
    let reads = 0
    const racing = new Proxy(db, {
      get(target, key) {
        if (key !== "select") return Reflect.get(target, key, target)
        return (fields: { score: typeof userSettings.practiceVsAiScore }) => ({
          from: (table: typeof userSettings) => ({
            where: (where: ReturnType<typeof eq>) => ({
              limit: async (count: number) => {
                const rows = await target.select(fields).from(table).where(where).limit(count)
                if (reads++ < times) await other()
                return rows
              },
            }),
          }),
        })
      },
    })
    getDBFromContext.mockResolvedValueOnce(racing)
    return () => reads
  }

  const finished = (result: "win" | "loss") => ({ debateType: "user_vs_bot", topic: "Topic", result })

  it("keeps both awards when the account's first two rounds finish together", async () => {
    const store = createPracticeVsAiStore("user-1")
    interleaveAward(() => store.applyGamificationAward!("user-1", finished("win")))
    const award = await store.applyGamificationAward!("user-1", finished("loss"))
    // Scored on top of the win, so Novice isn't announced twice.
    expect(award).toMatchObject({ points: 10, badgesAwarded: [], newScore: 60 })
    expect(await store.getGamificationProfile!("user-1")).toEqual({
      score: 60,
      badges: ["FirstWin", "Novice"],
      currentStreak: 1,
    })
  })

  it("keeps a badge and points earned while a later round's award is being saved", async () => {
    const store = createPracticeVsAiStore("user-1")
    await store.applyGamificationAward!("user-1", finished("loss"))
    interleaveAward(() => store.applyGamificationAward!("user-1", finished("win")))
    await store.applyGamificationAward!("user-1", finished("loss"))
    expect(await store.getGamificationProfile!("user-1")).toMatchObject({ score: 70, badges: ["Novice", "FirstWin"] })
  })

  it("awards onto a settings row with no points yet, leaving the other settings alone", async () => {
    await db.insert(userSettings).values({ userId: "user-1", fontSize: 18 })
    const store = createPracticeVsAiStore("user-1")
    // A setting saved mid-award isn't a clash, and isn't overwritten.
    const reads = interleaveAward(() =>
      db.update(userSettings).set({ fontFamily: "Georgia" }).where(eq(userSettings.userId, "user-1")),
    )
    await store.applyGamificationAward!("user-1", finished("win"))
    expect(reads()).toBe(1)
    const [row] = await db.select().from(userSettings).where(eq(userSettings.userId, "user-1"))
    expect(row).toMatchObject({ practiceVsAiScore: 50, fontSize: 18, fontFamily: "Georgia" })
  })

  it("fails instead of overwriting when the points never stop changing", async () => {
    const store = createPracticeVsAiStore("user-1")
    const reads = interleaveAward(() => store.applyGamificationAward!("user-1", finished("loss")), Infinity)
    await expect(store.applyGamificationAward!("user-1", finished("win"))).rejects.toThrow(/kept changing/)
    expect(reads()).toBe(8)
    expect(await store.getGamificationProfile!("user-1")).toMatchObject({ score: 80, badges: ["Novice"] })
  })
})

describe("createPracticeVsAiStore listDebates", () => {
  let db: Awaited<ReturnType<typeof freshDb>>

  beforeEach(async () => {
    db = await freshDb()
    getDBFromContext.mockResolvedValue(db)
  })

  async function insertDebate(overrides: { userId: string; topic: string; createdAt: number }) {
    await db.insert(practiceVsAiDebates).values({
      userId: overrides.userId,
      email: "debater@example.com",
      botName: "Yoda",
      topic: overrides.topic,
      outcome: "",
      result: "pending",
      data: JSON.stringify({
        email: "debater@example.com",
        botName: "Yoda",
        botLevel: "Legends",
        topic: overrides.topic,
        stance: "for",
        history: [],
        phaseTimings: [],
        createdAt: overrides.createdAt,
      }),
      createdAt: new Date(overrides.createdAt * 1000),
    })
  }

  it("lists a user's debates newest first, full transcript included", async () => {
    await insertDebate({ userId: "user-1", topic: "older", createdAt: 100 })
    await insertDebate({ userId: "user-1", topic: "newer", createdAt: 200 })

    const store = createPracticeVsAiStore("user-1")
    const debates = await store.listDebates!("debater@example.com")
    expect(debates.map((d) => d.topic)).toEqual(["newer", "older"])
    expect(debates[0].botName).toBe("Yoda")
  })

  it("does not include another user's debates", async () => {
    await insertDebate({ userId: "user-1", topic: "mine", createdAt: 100 })
    await insertDebate({ userId: "user-2", topic: "not mine", createdAt: 200 })

    const store = createPracticeVsAiStore("user-1")
    const debates = await store.listDebates!("debater@example.com")
    expect(debates.map((d) => d.topic)).toEqual(["mine"])
  })

  it("returns an empty list when the user has no debates", async () => {
    const store = createPracticeVsAiStore("user-1")
    expect(await store.listDebates!("debater@example.com")).toEqual([])
  })
})

describe("createPracticeVsAiStore listDebatePage", () => {
  let db: Awaited<ReturnType<typeof freshDb>>

  beforeEach(async () => {
    db = await freshDb()
    getDBFromContext.mockResolvedValue(db)
  })

  async function insert(userId: string, topic: string, createdAt: number) {
    const [row] = await db
      .insert(practiceVsAiDebates)
      .values({
        userId,
        email: "debater@example.com",
        botName: "Yoda",
        topic,
        outcome: "",
        result: "pending",
        data: JSON.stringify({ topic, history: [], phaseTimings: [], createdAt }),
        createdAt: new Date(createdAt * 1000),
      })
      .returning({ id: practiceVsAiDebates.id })
    return row.id
  }

  it("pages newest first on (created_at, id), breaking same-second ties by id", async () => {
    await insert("user-1", "a", 100)
    await insert("user-1", "b", 200)
    await insert("user-1", "c", 200)
    await insert("user-1", "d", 300)
    await insert("user-2", "not mine", 250)
    const store = createPracticeVsAiStore("user-1")

    const first = await store.listDebatePage!("debater@example.com", { limit: 2 })
    expect(first.debates.map((d) => d.topic)).toEqual(["d", "c"])
    expect(first.nextCursor).toMatch(/^200000\.\d+$/)

    const second = await store.listDebatePage!("debater@example.com", { limit: 2, cursor: first.nextCursor })
    expect(second.debates.map((d) => d.topic)).toEqual(["b", "a"])
    expect(second.nextCursor).toBeUndefined()
  })

  it("keeps its place when the last round shown is removed before the next page", async () => {
    await insert("user-1", "a", 100)
    const middle = await insert("user-1", "b", 200)
    await insert("user-1", "c", 300)
    const store = createPracticeVsAiStore("user-1")

    const first = await store.listDebatePage!("debater@example.com", { limit: 2 })
    expect(first.debates.map((d) => d.topic)).toEqual(["c", "b"])
    await store.deleteDebate!(String(middle), "debater@example.com")
    const second = await store.listDebatePage!("debater@example.com", { limit: 2, cursor: first.nextCursor })
    expect(second).toEqual({ debates: [expect.objectContaining({ topic: "a" })] })
  })

  it("rejects a cursor it didn't issue", async () => {
    const store = createPracticeVsAiStore("user-1")
    for (const cursor of ["", "abc", "1.2.3", "-1.2", "99999999999999999.1"]) {
      await expect(store.listDebatePage!("debater@example.com", { limit: 2, cursor })).rejects.toBeInstanceOf(
        InvalidDebateCursorError,
      )
    }
  })
})

describe("debate history cursors", () => {
  it("round-trips a row's created_at and id", () => {
    const cursor = formatDebateCursor({ id: 42, createdAt: new Date(1_700_000_000_000) })
    expect(cursor).toBe("1700000000000.42")
    expect(parseDebateCursor(cursor)).toEqual({ createdAtMs: 1_700_000_000_000, id: 42 })
    expect(parseDebateCursor("1700000000000")).toBeNull()
  })
})

describe("createPracticeVsAiStore deleteDebate", () => {
  beforeEach(async () => {
    getDBFromContext.mockResolvedValue(await freshDb())
  })

  const round = {
    email: "debater@example.com",
    botName: "Yoda",
    botLevel: "Legends",
    topic: "Tariffs",
    stance: "for",
    history: [],
    phaseTimings: [],
    createdAt: 100,
  }

  it("removes the user's round and reports it", async () => {
    const store = createPracticeVsAiStore("user-1")
    const id = await store.createDebate(round)
    const kept = await store.createDebate({ ...round, topic: "Nukes" })
    expect(await store.deleteDebate!(id, round.email)).toBe(true)
    expect(await store.getDebate(id)).toBeNull()
    expect((await store.listDebates!(round.email)).map((d) => d.id)).toEqual([kept])
    expect(await store.deleteDebate!(id, round.email)).toBe(false)
  })

  it("goes by the owning user, not the email passed in", async () => {
    const id = await createPracticeVsAiStore("user-2").createDebate(round)
    expect(await createPracticeVsAiStore("user-1").deleteDebate!(id, round.email)).toBe(false)
    expect(await createPracticeVsAiStore("user-2").getDebate(id)).not.toBeNull()
    expect(await createPracticeVsAiStore("user-2").deleteDebate!(id, "changed@example.com")).toBe(true)
  })

  it("answers false for a non-numeric id", async () => {
    expect(await createPracticeVsAiStore("user-1").deleteDebate!("guest_x", round.email)).toBe(false)
  })
})

describe("createPracticeVsAiStore setDebrief", () => {
  let db: Awaited<ReturnType<typeof freshDb>>

  beforeEach(async () => {
    db = await freshDb()
    getDBFromContext.mockResolvedValue(db)
  })

  const round = {
    email: "debater@example.com",
    botName: "Yoda",
    botLevel: "Legends",
    topic: "Tariffs",
    stance: "for",
    history: [{ sender: "User", text: "Tariffs raise prices." }],
    phaseTimings: [],
    createdAt: 100,
  }
  const debrief = { personaId: "socratic", text: "Why did your link hold?", savedAt: 200 }

  it("keeps the debrief in the round's data, leaving the rest of the record intact", async () => {
    const store = createPracticeVsAiStore("user-1")
    const id = await store.createDebate(round)
    await store.setDebrief!(id, debrief)

    const read = await store.getDebate(id)
    expect(read?.debrief).toEqual(debrief)
    expect(read?.history).toEqual(round.history)
    const [row] = await db.select().from(practiceVsAiDebates).where(eq(practiceVsAiDebates.id, Number(id)))
    expect(JSON.parse(row.data).debrief).toEqual(debrief)
    expect((await store.listDebates!("debater@example.com"))[0].debrief).toEqual(debrief)
  })

  it("replaces an earlier debrief", async () => {
    const store = createPracticeVsAiStore("user-1")
    const id = await store.createDebate(round)
    await store.setDebrief!(id, debrief)
    await store.setDebrief!(id, { personaId: "standard", text: "Weigh earlier.", savedAt: 300 })
    expect((await store.getDebate(id))?.debrief).toEqual({ personaId: "standard", text: "Weigh earlier.", savedAt: 300 })
  })

  it("keeps a later-written debrief when an older one is written last", async () => {
    const store = createPracticeVsAiStore("user-1")
    const id = await store.createDebate(round)
    const newer = { ...debrief, text: "Newer.", writtenAt: 2_000 }
    await expect(store.setDebrief!(id, newer)).resolves.toBe(true)
    await expect(store.setDebrief!(id, { ...debrief, text: "Older.", writtenAt: 1_000 })).resolves.toBe(false)
    expect((await store.getDebate(id))?.debrief).toEqual(newer)
  })

  it("never writes to another user's round", async () => {
    const id = await createPracticeVsAiStore("user-2").createDebate(round)
    await createPracticeVsAiStore("user-1").setDebrief!(id, debrief)
    expect((await createPracticeVsAiStore("user-2").getDebate(id))?.debrief).toBeUndefined()
  })

  it("ignores a non-numeric id", async () => {
    await expect(createPracticeVsAiStore("user-1").setDebrief!("guest_x", debrief)).resolves.toBeUndefined()
  })

  it("drops a malformed stored debrief instead of failing the round", async () => {
    await db.insert(practiceVsAiDebates).values({
      userId: "user-1",
      email: round.email,
      botName: round.botName,
      topic: round.topic,
      outcome: "",
      result: "pending",
      data: JSON.stringify({ ...round, debrief: { text: 42 } }),
    })
    const [read] = await createPracticeVsAiStore("user-1").listDebates!("debater@example.com")
    expect(read.topic).toBe("Tariffs")
    expect(read.debrief).toBeUndefined()
  })
})

describe("createPracticeVsAiStore setOutcome judge feedback style", () => {
  let db: Awaited<ReturnType<typeof freshDb>>

  beforeEach(async () => {
    db = await freshDb()
    getDBFromContext.mockResolvedValue(db)
  })

  const round = {
    email: "debater@example.com",
    botName: "Yoda",
    botLevel: "Legends",
    topic: "Tariffs",
    stance: "for",
    history: [{ sender: "User", text: "Tariffs raise prices." }],
    phaseTimings: [],
    createdAt: 100,
  }
  const verdict = '{"verdict":"User wins"}'

  it("keeps the style with the outcome in the round's data, leaving the rest intact", async () => {
    const store = createPracticeVsAiStore("user-1")
    const id = await store.createDebate(round)
    await store.setOutcome(id, verdict, { feedbackStyle: "socratic" })

    const read = await store.getDebate(id)
    expect(read?.judgeFeedbackStyle).toBe("socratic")
    expect(read?.outcome).toBe(verdict)
    expect(read?.history).toEqual(round.history)
    const [row] = await db.select().from(practiceVsAiDebates).where(eq(practiceVsAiDebates.id, Number(id)))
    expect(row.outcome).toBe(verdict)
    expect(JSON.parse(row.data).judgeFeedbackStyle).toBe("socratic")
    expect((await store.listDebates!("debater@example.com"))[0].judgeFeedbackStyle).toBe("socratic")
  })

  it("clears the style when the outcome is replaced without one (a concede)", async () => {
    const store = createPracticeVsAiStore("user-1")
    const id = await store.createDebate(round)
    await store.setOutcome(id, verdict, { feedbackStyle: "fact-checker" })
    await store.setOutcome(id, "User conceded")
    const read = await store.getDebate(id)
    expect(read?.outcome).toBe("User conceded")
    expect(read?.judgeFeedbackStyle).toBeUndefined()
    const [row] = await db.select().from(practiceVsAiDebates).where(eq(practiceVsAiDebates.id, Number(id)))
    expect(row.result).toBe("loss")
  })

  it("never writes to another user's round", async () => {
    const id = await createPracticeVsAiStore("user-2").createDebate(round)
    await createPracticeVsAiStore("user-1").setOutcome(id, verdict, { feedbackStyle: "socratic" })
    const read = await createPracticeVsAiStore("user-2").getDebate(id)
    expect(read?.outcome).toBeUndefined()
    expect(read?.judgeFeedbackStyle).toBeUndefined()
  })

  it("drops a malformed stored style instead of failing the round", async () => {
    await db.insert(practiceVsAiDebates).values({
      userId: "user-1",
      email: round.email,
      botName: round.botName,
      topic: round.topic,
      outcome: "",
      result: "pending",
      data: JSON.stringify({ ...round, judgeFeedbackStyle: 7 }),
    })
    const [read] = await createPracticeVsAiStore("user-1").listDebates!("debater@example.com")
    expect(read.topic).toBe("Tariffs")
    expect(read.judgeFeedbackStyle).toBeUndefined()
  })
})

describe("createPracticeVsAiStore saved round plan", () => {
  let db: Awaited<ReturnType<typeof freshDb>>

  beforeEach(async () => {
    db = await freshDb()
    getDBFromContext.mockResolvedValue(db)
  })

  const plan = {
    evidence: "without" as const,
    userArguments: [{ title: "Uninsured Deaths advantage", kind: "advantage" }],
    botArguments: [{ title: "Spending DA" }],
  }
  const round = {
    email: "debater@example.com",
    botName: "Yoda",
    botLevel: "Legends",
    topic: "Tariffs",
    stance: "for",
    history: [],
    phaseTimings: [],
    plan,
    createdAt: 100,
  }

  it("keeps the plan in the round's data and reads it back, through later writes too", async () => {
    const store = createPracticeVsAiStore("user-1")
    const id = await store.createDebate(round)
    await store.appendMessage!(id, { sender: "Bot", text: "Opening." })
    await store.setOutcome!(id, "User conceded")

    expect((await store.getDebate(id))?.plan).toEqual(plan)
    const [row] = await db.select().from(practiceVsAiDebates).where(eq(practiceVsAiDebates.id, Number(id)))
    expect(JSON.parse(row.data).plan).toEqual(plan)
    expect((await store.listDebates!("debater@example.com"))[0].plan).toEqual(plan)
  })

  it("drops a malformed stored plan instead of failing the round", async () => {
    await db.insert(practiceVsAiDebates).values({
      userId: "user-1",
      email: round.email,
      botName: round.botName,
      topic: round.topic,
      outcome: "",
      result: "pending",
      data: JSON.stringify({ ...round, plan: { evidence: "maybe" } }),
    })
    const [read] = await createPracticeVsAiStore("user-1").listDebates!("debater@example.com")
    expect(read.topic).toBe("Tariffs")
    expect(read.plan).toBeUndefined()
  })
})

describe("createPracticeVsAiStore getOwnDebate", () => {
  beforeEach(async () => {
    const db = await freshDb()
    await db.$client.execute(`
      CREATE TABLE documents (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id TEXT REFERENCES user(id) ON DELETE CASCADE,
        is_folder INTEGER NOT NULL DEFAULT 0
      )
    `)
    await db.$client.execute(`INSERT INTO documents (id, user_id, is_folder) VALUES (10, 'user-1', 0)`)
    getDBFromContext.mockResolvedValue(db)
  })

  const round = {
    email: "debater@example.com",
    botName: "Yoda",
    botLevel: "Legends",
    topic: "Tariffs",
    stance: "for",
    history: [{ sender: "User", text: "Tariffs raise prices." }],
    phaseTimings: [],
    createdAt: 100,
  }

  it("reads the user's own round with its transcript, by owner rather than email", async () => {
    const store = createPracticeVsAiStore("user-1")
    const id = await store.createDebate(round)
    const read = await store.getOwnDebate!(id, "changed@example.com")
    expect(read?.id).toBe(id)
    expect(read?.topic).toBe("Tariffs")
    expect(read?.history).toEqual(round.history)
  })

  it("answers null for another user's round, a removed one or a non-numeric id", async () => {
    const theirs = await createPracticeVsAiStore("user-2").createDebate(round)
    const store = createPracticeVsAiStore("user-1")
    expect(await store.getOwnDebate!(theirs, round.email)).toBeNull()
    const mine = await store.createDebate(round)
    await store.deleteDebate!(mine, round.email)
    expect(await store.getOwnDebate!(mine, round.email)).toBeNull()
    expect(await store.getOwnDebate!("guest_x", round.email)).toBeNull()
  })

  it("keeps a saved doc that still exists and drops one that is gone", async () => {
    const store = createPracticeVsAiStore("user-1")
    const kept = await store.createDebate(round)
    await store.setSavedDoc!(kept, 10, round.email)
    expect((await store.getOwnDebate!(kept, round.email))?.savedDocId).toBe(10)
    const gone = await store.createDebate({ ...round, savedDocId: 999 })
    expect((await store.getOwnDebate!(gone, round.email))?.savedDocId).toBeUndefined()
  })
})

describe("createPracticeVsAiStore setSavedDoc", () => {
  let db: Awaited<ReturnType<typeof freshDb>>

  beforeEach(async () => {
    db = await freshDb()
    // Only the `documents` columns the ownership check reads.
    await db.$client.execute(`
      CREATE TABLE documents (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id TEXT REFERENCES user(id) ON DELETE CASCADE,
        is_folder INTEGER NOT NULL DEFAULT 0
      )
    `)
    await db.$client.execute(`INSERT INTO documents (id, user_id, is_folder) VALUES (10, 'user-1', 0)`)
    await db.$client.execute(`INSERT INTO documents (id, user_id, is_folder) VALUES (11, 'user-1', 0)`)
    await db.$client.execute(`INSERT INTO documents (id, user_id, is_folder) VALUES (20, 'user-2', 0)`)
    await db.$client.execute(`INSERT INTO documents (id, user_id, is_folder) VALUES (30, 'user-1', 1)`)
    await db.$client.execute(`INSERT INTO documents (id, user_id, is_folder) VALUES (40, NULL, 0)`)
    getDBFromContext.mockResolvedValue(db)
  })

  const round = {
    email: "debater@example.com",
    botName: "Yoda",
    botLevel: "Legends",
    topic: "Tariffs",
    stance: "for",
    history: [{ sender: "User", text: "Tariffs raise prices." }],
    phaseTimings: [],
    createdAt: 100,
  }

  it("keeps the user's own doc id in the round's data and reads it back, replacing an earlier one", async () => {
    const store = createPracticeVsAiStore("user-1")
    const id = await store.createDebate(round)
    await expect(store.setSavedDoc!(id, 10, round.email)).resolves.toBe(true)
    expect((await store.getDebate(id))?.savedDocId).toBe(10)
    expect((await store.getDebate(id))?.history).toEqual(round.history)

    await expect(store.setSavedDoc!(id, 11, round.email)).resolves.toBe(true)
    const [row] = await db.select().from(practiceVsAiDebates).where(eq(practiceVsAiDebates.id, Number(id)))
    expect(JSON.parse(row.data).savedDocId).toBe(11)
    expect((await store.listDebates!(round.email))[0].savedDocId).toBe(11)
    // Later writes to the round keep the link.
    await store.setOutcome(id, "User conceded")
    expect((await store.getDebate(id))?.savedDocId).toBe(11)
  })

  it("refuses another user's doc, a folder, a signed-out file or a missing doc", async () => {
    const store = createPracticeVsAiStore("user-1")
    const id = await store.createDebate(round)
    for (const docId of [20, 30, 40, 999]) {
      await expect(store.setSavedDoc!(id, docId, round.email)).resolves.toBe(false)
    }
    expect((await store.getDebate(id))?.savedDocId).toBeUndefined()
  })

  it("never links another user's round, and ignores a non-numeric id or a malformed doc id", async () => {
    const theirs = await createPracticeVsAiStore("user-2").createDebate(round)
    const store = createPracticeVsAiStore("user-1")
    await expect(store.setSavedDoc!(theirs, 10, round.email)).resolves.toBe(false)
    expect((await createPracticeVsAiStore("user-2").getDebate(theirs))?.savedDocId).toBeUndefined()
    await expect(store.setSavedDoc!("guest_x", 10, round.email)).resolves.toBe(false)
    const mine = await store.createDebate(round)
    await expect(store.setSavedDoc!(mine, 0, round.email)).resolves.toBe(false)
    await expect(store.setSavedDoc!(mine, 1.5, round.email)).resolves.toBe(false)
  })

  it("Debate History forgets a linked doc that was deleted, and keeps the rest", async () => {
    const store = createPracticeVsAiStore("user-1")
    const gone = await store.createDebate(round)
    const kept = await store.createDebate(round)
    const unlinked = await store.createDebate(round)
    await store.setSavedDoc!(gone, 10, round.email)
    await store.setSavedDoc!(kept, 11, round.email)
    await db.$client.execute(`DELETE FROM documents WHERE id = 10`)

    const page = await store.listDebatePage!(round.email, { limit: 10 })
    const byId = new Map(page.debates.map((debate) => [debate.id, debate]))
    expect(byId.get(gone)?.savedDocId).toBeUndefined()
    expect(byId.get(gone)?.history).toEqual(round.history)
    expect(byId.get(kept)?.savedDocId).toBe(11)
    expect(byId.get(unlinked)?.savedDocId).toBeUndefined()
    expect((await store.listDebates!(round.email)).find((debate) => debate.id === gone)?.savedDocId).toBeUndefined()
    // Only the response changes; the stored blob still names the old doc.
    const [row] = await db.select().from(practiceVsAiDebates).where(eq(practiceVsAiDebates.id, Number(gone)))
    expect(JSON.parse(row.data).savedDocId).toBe(10)
  })

  it("forgets a link to a doc that is now a folder or another user's", async () => {
    const records = [
      { ...round, id: "1", savedDocId: 11 },
      { ...round, id: "2", savedDocId: 20 },
      { ...round, id: "3", savedDocId: 30 },
      { ...round, id: "4", savedDocId: 11 },
    ]
    const read = await dropMissingSavedDocs(db, "user-1", records)
    expect(read.map((record) => record.savedDocId)).toEqual([11, undefined, undefined, 11])
  })

  it("skips the lookup when no round is linked, and keeps links when the lookup fails", async () => {
    const select = vi.fn(() => {
      throw new Error("no such table: documents")
    })
    const broken = { select } as unknown as typeof db
    const plain = [{ ...round, id: "1" }]
    await expect(dropMissingSavedDocs(broken, "user-1", plain)).resolves.toBe(plain)
    expect(select).not.toHaveBeenCalled()
    const linked = [{ ...round, id: "2", savedDocId: 999 }]
    await expect(dropMissingSavedDocs(broken, "user-1", linked)).resolves.toEqual(linked)
    expect(select).toHaveBeenCalledTimes(1)
  })

  it("drops a malformed stored doc id instead of failing the round", async () => {
    await db.insert(practiceVsAiDebates).values({
      userId: "user-1",
      email: round.email,
      botName: round.botName,
      topic: round.topic,
      outcome: "",
      result: "pending",
      data: JSON.stringify({ ...round, savedDocId: "10" }),
    })
    const [read] = await createPracticeVsAiStore("user-1").listDebates!(round.email)
    expect(read.topic).toBe("Tariffs")
    expect(read.savedDocId).toBeUndefined()
  })
})

describe("createPracticeVsAiStore transcripts", () => {
  beforeEach(async () => {
    getDBFromContext.mockResolvedValue(await freshDb())
  })

  const round = {
    email: "debater@example.com",
    botName: "Yoda",
    botLevel: "Legends",
    topic: "Tariffs",
    stance: "for",
    history: [],
    phaseTimings: [],
    createdAt: 100,
  }
  const user = { sender: "User", text: "Tariffs raise prices.", phase: "Opening Statements" }
  const bot = { sender: "Bot", text: "They protect jobs." }

  it("keeps the user's speeches beside the bot's, and never a shorter transcript", async () => {
    const store = createPracticeVsAiStore("user-1")
    const id = await store.createDebate(round)
    expect(await store.saveHistory!(id, [user, bot])).toBe(true)
    expect((await store.getDebate(id))?.history).toEqual([user, bot])
    expect(await store.saveHistory!(id, [bot])).toBe(false)
    expect((await store.getDebate(id))?.history).toEqual([user, bot])
  })

  it("writes the finished transcript with the outcome, and keeps the stored one when there is none", async () => {
    const store = createPracticeVsAiStore("user-1")
    const id = await store.createDebate(round)
    await store.setOutcome(id, "User conceded", { history: [bot, user] })
    await store.setOutcome(id, "User conceded")
    expect(await store.getDebate(id)).toMatchObject({ outcome: "User conceded", history: [bot, user] })
  })

  it("ignores another user's round, a missing one and a malformed id", async () => {
    const id = await createPracticeVsAiStore("user-1").createDebate(round)
    const other = createPracticeVsAiStore("user-2")
    for (const target of [id, "999", "abc"]) expect(await other.saveHistory!(target, [user])).toBe(false)
    expect((await createPracticeVsAiStore("user-1").getDebate(id))?.history).toEqual([])
  })
})

describe("createPracticeVsAiStore writes that overlap", () => {
  let db: Awaited<ReturnType<typeof freshDb>>

  beforeEach(async () => {
    db = await freshDb()
    getDBFromContext.mockResolvedValue(db)
  })

  const user = { sender: "User", text: "Tariffs raise prices.", phase: "Opening Statements" }
  const bot = { sender: "Bot", text: "They protect jobs." }
  const debrief = { personaId: "socratic", text: "Why did your link hold?", savedAt: 200, writtenAt: 2_000 }
  const round = {
    email: "debater@example.com",
    botName: "Yoda",
    botLevel: "Legends",
    topic: "Tariffs",
    stance: "for",
    history: [user],
    phaseTimings: [],
    createdAt: 100,
  }

  /**
   * Let `other` land after a store call has read the round and before it
   * writes: `db.update` is the first thing the call does after that read.
   * Runs for the first `times` updates; returns how many updates were tried.
   */
  function interleave(other: () => Promise<unknown>, times = 1) {
    let updates = 0
    const racing = new Proxy(db, {
      get(target, key) {
        if (key !== "update") return Reflect.get(target, key, target)
        return (table: typeof practiceVsAiDebates) => ({
          set: (values: Partial<typeof practiceVsAiDebates.$inferInsert>) => ({
            where: (where: ReturnType<typeof eq>) => ({
              returning: async () => {
                if (updates++ < times) await other()
                return target.update(table).set(values).where(where).returning({ id: practiceVsAiDebates.id })
              },
            }),
          }),
        })
      },
    })
    getDBFromContext.mockResolvedValueOnce(racing)
    return () => updates
  }

  async function savedRound() {
    const store = createPracticeVsAiStore("user-1")
    return { store, id: await store.createDebate(round) }
  }

  it("keeps a debrief saved while the round is being linked to a doc", async () => {
    const { store, id } = await savedRound()
    await db.$client.execute(
      `CREATE TABLE documents (id INTEGER PRIMARY KEY, user_id TEXT NOT NULL, is_folder INTEGER NOT NULL DEFAULT 0)`,
    )
    await db.$client.execute(`INSERT INTO documents (id, user_id) VALUES (7, 'user-1')`)
    interleave(() => store.setDebrief!(id, debrief))
    await expect(store.setSavedDoc!(id, 7, round.email)).resolves.toBe(true)
    expect(await store.getDebate(id)).toMatchObject({ savedDocId: 7, debrief })
  })

  it("keeps a verdict that lands while a debrief is being saved", async () => {
    const { store, id } = await savedRound()
    interleave(() => store.setOutcome(id, "User conceded", { history: [user, bot] }))
    await expect(store.setDebrief!(id, debrief)).resolves.toBe(true)
    expect(await store.getDebate(id)).toMatchObject({ outcome: "User conceded", history: [user, bot], debrief })
  })

  it("keeps a debrief that lands while the verdict is being saved", async () => {
    const { store, id } = await savedRound()
    interleave(() => store.setDebrief!(id, debrief))
    await store.setOutcome(id, "User conceded")
    expect(await store.getDebate(id)).toMatchObject({ outcome: "User conceded", debrief })
    const [row] = await db.select().from(practiceVsAiDebates).where(eq(practiceVsAiDebates.id, Number(id)))
    expect(row.result).toBe("loss")
  })

  it("calls only one of two overlapping finishes the round's first", async () => {
    const { store, id } = await savedRound()
    const landed: unknown[] = []
    interleave(async () => landed.push(await store.setOutcome(id, "User conceded")))
    await expect(store.setOutcome(id, "{}")).resolves.toBe(false)
    expect(landed).toEqual([true])
    await expect(store.setOutcome(id, "User conceded")).resolves.toBe(false)
  })

  it("doesn't call another user's or a missing round finished", async () => {
    const { store, id } = await savedRound()
    await expect(createPracticeVsAiStore("user-2").setOutcome(id, "User conceded")).resolves.toBeUndefined()
    await expect(store.setOutcome("999", "User conceded")).resolves.toBeUndefined()
    await expect(store.setOutcome(id, "User conceded")).resolves.toBe(true)
  })

  it("checks again after a clash: a longer transcript and a later debrief still win", async () => {
    const { store, id } = await savedRound()
    interleave(() => store.saveHistory!(id, [user, bot, user]))
    await store.saveHistory!(id, [user, bot])
    expect((await store.getDebate(id))?.history).toEqual([user, bot, user])

    interleave(() => store.setDebrief!(id, debrief))
    await expect(store.setDebrief!(id, { ...debrief, text: "Older.", writtenAt: 1_000 })).resolves.toBe(false)
    expect((await store.getDebate(id))?.debrief).toEqual(debrief)
  })

  it("appends each of two overlapping messages once", async () => {
    const { store, id } = await savedRound()
    interleave(() => store.appendMessage!(id, bot))
    await store.appendMessage!(id, user)
    expect((await store.getDebate(id))?.history).toEqual([user, bot, user])
  })

  it("doesn't bring back a round removed during the write", async () => {
    const { store, id } = await savedRound()
    interleave(() => store.deleteDebate!(id, round.email))
    await expect(store.setDebrief!(id, debrief)).resolves.toBeUndefined()
    expect(await store.getDebate(id)).toBeNull()
  })

  it("fails instead of overwriting when the round never stops changing", async () => {
    const { store, id } = await savedRound()
    const updates = interleave(() => store.appendMessage!(id, bot), Infinity)
    await expect(store.setOutcome(id, "User conceded")).rejects.toThrow(/kept changing/)
    expect(updates()).toBe(8)
    const read = await store.getDebate(id)
    expect(read?.outcome).toBeUndefined()
    expect(read?.history).toHaveLength(9)
  })
})
