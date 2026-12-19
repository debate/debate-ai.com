/**
 * @fileoverview Upsert of modern debate_topic_years rows used by admin topic approve.
 */
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { describe, expect, it } from "vite-plus/test";
import * as schema from "../../database/schema";
import {
  readDebateTopicYears,
  resetRankingsCatalogTablesForTests,
  upsertModernDebateTopicYear,
} from "../rankings-catalog-store";

type Db = Parameters<typeof upsertModernDebateTopicYear>[0];

function openDb(): Db {
  resetRankingsCatalogTablesForTests();
  return drizzle(createClient({ url: ":memory:" }), { schema }) as unknown as Db;
}

describe("upsertModernDebateTopicYear", () => {
  it("inserts and replaces a modern year payload", async () => {
    const db = openDb();
    await upsertModernDebateTopicYear(db, 2027, {
      year: 2027,
      policy_topic: "Resolved: First.",
      ld_topics: [{ start_month: "September", topic: "Resolved: LD one." }],
    });
    await upsertModernDebateTopicYear(db, 2027, {
      year: 2027,
      policy_topic: "Resolved: Second.",
      ld_topics: [
        { start_month: "September", topic: "Resolved: LD one." },
        { start_month: "November", topic: "Resolved: LD two." },
      ],
    });
    const years = await readDebateTopicYears(db, "modern");
    expect(years).toHaveLength(1);
    expect(years?.[0]).toMatchObject({
      year: 2027,
      policy_topic: "Resolved: Second.",
    });
    expect((years?.[0] as { ld_topics: unknown[] }).ld_topics).toHaveLength(2);
  });
});
