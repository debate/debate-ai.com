import { createClient } from "@libsql/client"
import { drizzle } from "drizzle-orm/libsql"
import { beforeEach, describe, expect, it, vi } from "vite-plus/test"

import * as schema from "@/lib/database/schema"
import { debateCards } from "@/lib/database/schema"
import { applySchema } from "@/lib/database/__tests__/schema-sql"
import { createCardFts } from "../card-fts"

vi.mock("@/lib/database/context", () => ({
  getDBFromContext: vi.fn(),
  getCorpusDBFromContext: vi.fn(),
}))

import { getDBFromContext, getCorpusDBFromContext } from "@/lib/database/context"
import { loadSourceBrowsePage, listFeaturedSourceLinks, resetSourceBrowseCache } from "../source-browse"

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
})