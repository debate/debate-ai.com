import { createClient } from "@libsql/client"
import { desc } from "drizzle-orm"
import { drizzle } from "drizzle-orm/libsql"
import { beforeEach, describe, expect, it, vi } from "vite-plus/test"

import * as schema from "@/lib/database/schema"
import { debateCards } from "@/lib/database/schema"
import { applySchema } from "@/lib/database/__tests__/schema-sql"
import { createCardFts } from "../card-fts"

vi.mock("@/lib/database/context", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/database/context")>()
  return {
    ...actual,
    getDBFromContext: vi.fn(),
    getCorpusDBFromContext: vi.fn(),
  }
})

import {
  getDBFromContext,
  getCorpusDBFromContext,
  markSourceBrowseBusy,
  runWithContext,
  sourceBrowseWasBusy,
} from "@/lib/database/context"
import { D1TimeoutError } from "@/lib/database/d1-retry"
import { buildCardSearchWhere } from "../debate-card-search"
import {
  isSourceBrowseUnavailable,
  loadSourceBrowsePage,
  listFeaturedSourceLinks,
  resetSourceBrowseCache,
} from "../source-browse"
import { withSourceBrowseBusyStatus } from "../source-browse-status"

async function freshDb() {
  const client = createClient({ url: ":memory:" })
  await applySchema(client)
  const db = drizzle(client, { schema })
  await createCardFts(db)
  return db
}

function card(overrides: Partial<typeof debateCards.$inferInsert> = {}) {
  return {
    id: 1,
    tag: "Example tag",
    cite: "Author 24",
    fullcite: "Author, 2024",
    summary: "Summary",
    spoken: "spoken",
    fulltext: "fulltext",
    textLength: 100,
    markup: "<p>body</p>",
    pocket: "DA",
    hat: "1NC",
    block: "Block",
    bucketId: 1,
    duplicateCount: 1,
    side: "n",
    caselistDisplayName: "NDT",
    year: 2024,
    event: "CX",
    level: "College",
    sourceFile: "shard.parquet",
    importedAt: 0,
    sourceUrl: "",
    ...overrides,
  }
}

describe("listFeaturedSourceLinks", () => {
  it("includes type aggregations and featured outlets", () => {
    const hrefs = listFeaturedSourceLinks().map((link) => link.href)
    expect(hrefs).toContain("/source/books")
    expect(hrefs).toContain("/source/journals")
    expect(hrefs).toContain("/source/nytimes")
    expect(hrefs).toContain("/source/slate")
  })
})

describe("source browse query plan", () => {
  it("SEARCHEs FTS and source_url instead of scanning debate_cards", async () => {
    const client = createClient({ url: ":memory:" })
    await applySchema(client)
    const db = drizzle(client, { schema })
    await createCardFts(db)
    const where = buildCardSearchWhere({ source: "migrationpolicy" })
    const built = db
      .select({ id: debateCards.id })
      .from(debateCards)
      .where(where)
      .orderBy(desc(debateCards.duplicateCount), desc(debateCards.id))
      .limit(40)
      .toSQL()
    const explained = await client.execute({ sql: `EXPLAIN QUERY PLAN ${built.sql}`, args: built.params as never })
    const details = explained.rows.map((row) => String(row.detail)).join(" ")
    expect(built.sql.toLowerCase()).not.toContain("like")
    expect(details).toContain("debate_cards_fts")
    expect(details).toContain("idx_debate_cards_source_url")
    expect(details).not.toMatch(/SCAN debate_cards(?!_)/)
  })
})

describe("loadSourceBrowsePage", () => {
  beforeEach(() => {
    resetSourceBrowseCache()
    vi.mocked(getDBFromContext).mockReset()
    vi.mocked(getCorpusDBFromContext).mockReset()
  })

  it("returns null for an empty slug", async () => {
    await expect(loadSourceBrowsePage("   ")).resolves.toBeNull()
  })

  it("lists top nytimes cards for an outlet page", async () => {
    const db = await freshDb()
    await db.insert(debateCards).values([
      card({
        id: 1,
        tag: "NYT card",
        cite: "Brooks 23, The New York Times",
        sourceUrl: "https://www.nytimes.com/2023/01/01/opinion/a.html",
        duplicateCount: 12,
      }),
      card({
        id: 2,
        tag: "Slate card",
        cite: "Smith 21, Slate Magazine",
        sourceUrl: "https://slate.com/news/a.html",
        duplicateCount: 99,
      }),
    ])
    vi.mocked(getCorpusDBFromContext).mockResolvedValue(db as never)

    const page = await loadSourceBrowsePage("nytimes")
    expect(page?.target).toMatchObject({ kind: "outlet", slug: "nytimes" })
    expect(page?.cards.map((row) => row.tag)).toEqual(["NYT card"])
    expect(page?.journals).toEqual([])
  })

  it("lists journal cards and top journal hosts for /source/journals", async () => {
    const db = await freshDb()
    await db.insert(debateCards).values([
      card({
        id: 1,
        tag: "DOI card",
        cite: "Author 21",
        sourceUrl: "https://doi.org/10.1287/isre.2021.0615",
        duplicateCount: 5,
      }),
      card({
        id: 2,
        tag: "Nature card",
        cite: "Lee 22",
        sourceUrl: "https://www.nature.com/articles/example",
        duplicateCount: 8,
      }),
      card({
        id: 3,
        tag: "News card",
        cite: "Brooks 23",
        sourceUrl: "https://www.nytimes.com/2023/01/01/opinion/a.html",
        duplicateCount: 50,
      }),
    ])
    vi.mocked(getCorpusDBFromContext).mockResolvedValue(db as never)

    const page = await loadSourceBrowsePage("journals")
    expect(page?.target).toMatchObject({ kind: "type", slug: "journals" })
    expect(page?.cards.map((row) => row.tag)).toEqual(["Nature card", "DOI card"])
    expect(page?.journals.some((journal) => journal.slug === "nature")).toBe(true)
  })

  it("does not retry a D1 overload, and marks the request busy", async () => {
    let selectCalls = 0
    const overloaded = new Error(
      "D1_ERROR: D1 DB is overloaded. Too many resources consumed within a 10 second window",
    )
    const chain = {
      from: () => chain,
      where: () => chain,
      orderBy: () => chain,
      limit: () => {
        selectCalls++
        return Promise.reject(overloaded)
      },
    }
    vi.mocked(getCorpusDBFromContext).mockResolvedValue({
      select: () => chain,
      all: async () => {
        throw overloaded
      },
      run: async () => {
        throw overloaded
      },
    } as never)

    await runWithContext({}, async () => {
      await expect(loadSourceBrowsePage("migrationpolicy")).rejects.toBe(overloaded)
      expect(sourceBrowseWasBusy()).toBe(true)
    })
    expect(selectCalls).toBe(1)
  })

  it("treats a browse timeout as busy and does not retry", async () => {
    let selectCalls = 0
    const timeout = new D1TimeoutError("source browse", 4000)
    const chain = {
      from: () => chain,
      where: () => chain,
      orderBy: () => chain,
      limit: () => {
        selectCalls++
        return Promise.reject(timeout)
      },
    }
    vi.mocked(getCorpusDBFromContext).mockResolvedValue({
      select: () => chain,
      all: async () => [{ complete: 1 }],
      run: async () => undefined,
    } as never)

    expect(isSourceBrowseUnavailable(timeout)).toBe(true)
    await runWithContext({}, async () => {
      await expect(loadSourceBrowsePage("fhi")).rejects.toBe(timeout)
      expect(sourceBrowseWasBusy()).toBe(true)
    })
    expect(selectCalls).toBe(1)
  })

  it("serves a stale cached page on overload instead of failing", async () => {
    const db = await freshDb()
    await db.insert(debateCards).values([
      card({
        id: 1,
        tag: "MPI card",
        cite: "Author 21",
        sourceUrl: "https://www.migrationpolicy.org/article/example",
        duplicateCount: 4,
      }),
    ])
    vi.mocked(getCorpusDBFromContext).mockResolvedValue(db as never)
    const first = await loadSourceBrowsePage("migrationpolicy")
    expect(first?.cards.map((row) => row.tag)).toEqual(["MPI card"])

    const later = Date.now() + 6 * 60 * 1000
    vi.spyOn(Date, "now").mockReturnValue(later)
    const overloaded = new Error(
      "D1_ERROR: D1 DB is overloaded. Too many resources consumed within a 10 second window",
    )
    vi.mocked(getCorpusDBFromContext).mockResolvedValue({
      select: () => {
        throw overloaded
      },
      all: async () => {
        throw overloaded
      },
      run: async () => {
        throw overloaded
      },
    } as never)

    await runWithContext({}, async () => {
      const stale = await loadSourceBrowsePage("migrationpolicy")
      expect(stale?.cards.map((row) => row.tag)).toEqual(["MPI card"])
      expect(sourceBrowseWasBusy()).toBe(false)
    })
    vi.restoreAllMocks()
  })
})

describe("withSourceBrowseBusyStatus", () => {
  it("answers 503 with Retry-After and keeps the busy body", async () => {
    const response = withSourceBrowseBusyStatus(
      new Response("<p>This source list is busy right now.</p>", {
        status: 200,
        headers: { "content-type": "text/html" },
      }),
    )
    expect(response.status).toBe(503)
    expect(response.headers.get("Retry-After")).toBe("5")
    expect(response.headers.get("Cache-Control")).toBe("no-store")
    expect(await response.text()).toContain("busy right now")
  })
})

describe("source browse busy flag", () => {
  it("is unset until the load marks the request", async () => {
    await runWithContext({}, async () => {
      expect(sourceBrowseWasBusy()).toBe(false)
      markSourceBrowseBusy()
      expect(sourceBrowseWasBusy()).toBe(true)
    })
  })
})