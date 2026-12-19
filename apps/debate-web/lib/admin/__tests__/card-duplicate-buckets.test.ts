/**
 * @fileoverview Near-duplicate bucket scan: CASE updates leave read counts
 * alone, and a page of near-identical bodies shares one bucket_id.
 */
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { freshSchemaDb } from "../../database/__tests__/schema-sql";
import { debateCards } from "../../database/schema";
import type { CardTextBucket } from "../../search/card-text-store";
import {
  buildBucketIdStatements,
  readDuplicateBucketStats,
  scanDuplicateBucketsPage,
} from "../card-duplicate-buckets";

const BODY =
  "Nuclear deterrence remains stable because rival arsenals guarantee retaliation and modernization programs reinforce that guarantee rather than undermining strategic balance between adversaries during regional crises.";

function memoryBucket(): CardTextBucket & { objects: Map<string, string> } {
  const objects = new Map<string, string>();
  return {
    objects,
    async put(key, value) {
      objects.set(key, typeof value === "string" ? value : String(value));
    },
    async get(key) {
      const value = objects.get(key);
      return value === undefined ? null : { text: async () => value };
    },
    async delete(key) {
      objects.delete(key);
    },
  };
}

type TestDb = Awaited<ReturnType<typeof freshSchemaDb>>;

async function insertCard(
  db: TestDb,
  partial: { id: number; fulltext: string; duplicateCount: number; bucketId?: number },
) {
  await db.insert(debateCards).values({
    id: partial.id,
    tag: "Warming",
    cite: "Smith 24",
    fullcite: "Smith 24",
    summary: `Summary for ${partial.id}`,
    spoken: "highlighted fragment",
    fulltext: partial.fulltext,
    textLength: partial.fulltext.length,
    markup: `<p>${partial.fulltext}</p>`,
    pocket: "",
    hat: "",
    block: "",
    bucketId: partial.bucketId ?? 0,
    duplicateCount: partial.duplicateCount,
    side: "Neg",
    caselistDisplayName: "Demo",
    year: 2025,
    event: "ld",
    level: "hs",
    sourceFile: "test.parquet",
    sourceUrl: "",
  });
}

describe("buildBucketIdStatements", () => {
  it("updates bucket_id only and leaves duplicate_count alone", async () => {
    const db = await freshSchemaDb();
    await insertCard(db, { id: 1, fulltext: BODY, duplicateCount: 42, bucketId: 0 });
    await insertCard(db, { id: 2, fulltext: BODY, duplicateCount: 7, bucketId: 0 });

    for (const statement of buildBucketIdStatements(db, [
      { id: 1, bucketId: 1 },
      { id: 2, bucketId: 1 },
    ])) {
      await statement;
    }

    const rows = await db.select().from(debateCards).orderBy(debateCards.id);
    expect(rows.map((row) => ({ id: row.id, bucketId: row.bucketId, duplicateCount: row.duplicateCount }))).toEqual([
      { id: 1, bucketId: 1, duplicateCount: 42 },
      { id: 2, bucketId: 1, duplicateCount: 7 },
    ]);
  });
});

describe("scanDuplicateBucketsPage", () => {
  let db: TestDb;
  let bucket: ReturnType<typeof memoryBucket>;

  beforeEach(async () => {
    db = await freshSchemaDb();
    bucket = memoryBucket();
  });

  it("buckets near-duplicates across a page and preserves read counts", async () => {
    await insertCard(db, { id: 10, fulltext: BODY, duplicateCount: 12 });
    await insertCard(db, {
      id: 20,
      fulltext: BODY.replace("regional crises", "regional crisis windows"),
      duplicateCount: 3,
    });
    await insertCard(db, {
      id: 30,
      fulltext: "Trade tariffs reshape agriculture markets and subsidy schedules worldwide.",
      duplicateCount: 99,
    });

    const page = await scanDuplicateBucketsPage(db, bucket, 0, 50, { reset: true });
    expect(page.done).toBe(true);
    expect(page.cardsUpdated).toBeGreaterThanOrEqual(2);
    expect(page.bucketsFormed).toBe(1);

    const rows = await db.select().from(debateCards).orderBy(debateCards.id);
    const byId = new Map(rows.map((row) => [row.id, row]));
    expect(byId.get(10)?.bucketId).toBe(10);
    expect(byId.get(20)?.bucketId).toBe(10);
    expect(byId.get(30)?.bucketId).toBe(0);
    expect(byId.get(10)?.duplicateCount).toBe(12);
    expect(byId.get(20)?.duplicateCount).toBe(3);
    expect(byId.get(30)?.duplicateCount).toBe(99);

    const stats = await readDuplicateBucketStats(db);
    expect(stats.total).toBe(3);
    expect(stats.withBucket).toBe(2);
    expect(stats.multiCardBuckets).toBe(1);
  });

  it("hydrates fulltext from R2 when D1 columns were emptied", async () => {
    await insertCard(db, { id: 1, fulltext: "", duplicateCount: 5 });
    await insertCard(db, { id: 2, fulltext: "", duplicateCount: 8 });
    await db.update(debateCards).set({ markup: "" }).where(eq(debateCards.id, 1));
    await db.update(debateCards).set({ markup: "" }).where(eq(debateCards.id, 2));
    await bucket.put("cards/1.json", JSON.stringify({ fulltext: BODY, markup: `<p>${BODY}</p>` }));
    await bucket.put("cards/2.json", JSON.stringify({ fulltext: BODY, markup: `<p>${BODY}</p>` }));

    const page = await scanDuplicateBucketsPage(db, bucket, 0, 20, { reset: true });
    expect(page.bucketsFormed).toBe(1);
    const rows = await db.select().from(debateCards).orderBy(debateCards.id);
    expect(rows.every((row) => row.bucketId === 1)).toBe(true);
    expect(rows.map((row) => row.duplicateCount)).toEqual([5, 8]);
  });

  it("updates an earlier seed when a later page joins its bucket", async () => {
    await insertCard(db, { id: 1, fulltext: BODY, duplicateCount: 11 });
    await insertCard(db, { id: 2, fulltext: BODY, duplicateCount: 4 });

    const first = await scanDuplicateBucketsPage(db, bucket, 0, 1, { reset: true });
    expect(first.done).toBe(false);
    expect((await db.select().from(debateCards).where(eq(debateCards.id, 1)))[0]?.bucketId).toBe(0);

    const second = await scanDuplicateBucketsPage(db, bucket, first.nextAfterId, 1);
    expect(second.bucketsFormed).toBe(1);
    // A full page (limit rows) is not marked done; the empty follow-up is.
    expect(second.done).toBe(false);

    const rows = await db.select().from(debateCards).orderBy(debateCards.id);
    expect(rows.map((row) => row.bucketId)).toEqual([1, 1]);
    expect(rows.map((row) => row.duplicateCount)).toEqual([11, 4]);

    const third = await scanDuplicateBucketsPage(db, bucket, second.nextAfterId, 1);
    expect(third.done).toBe(true);
  });
});
