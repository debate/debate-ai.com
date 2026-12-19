/**
 * @fileoverview Synergy Slayer MDX D1 store: ensure table, upsert, get, list, delete, seed.
 */
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { beforeEach, describe, expect, it } from "vite-plus/test";
import * as schema from "@/lib/database/schema";
import {
  countSynergySlayerMdx,
  deleteSynergySlayerMdx,
  getSynergySlayerMdx,
  isValidSynergySlug,
  listSynergySlayerMdxSummaries,
  normalizeSynergySlug,
  resetEnsuredSynergySlayerMdxTable,
  seedSynergySlayerMdx,
  upsertSynergySlayerMdx,
} from "../store";

function freshDb() {
  resetEnsuredSynergySlayerMdxTable();
  const client = createClient({ url: ":memory:" });
  return drizzle(client, { schema });
}

describe("normalizeSynergySlug / isValidSynergySlug", () => {
  it("strips journal/ prefix and .mdx", () => {
    expect(normalizeSynergySlug("journal/critiques/index.mdx")).toBe("critiques/index");
    expect(normalizeSynergySlug("/critiques/01-concerned-reader-standard")).toBe(
      "critiques/01-concerned-reader-standard",
    );
  });

  it("accepts paper slugs and rejects traversal", () => {
    expect(isValidSynergySlug("critiques/index")).toBe(true);
    expect(isValidSynergySlug("critiques/../secret")).toBe(false);
  });
});

describe("synergy_slayer_mdx store", () => {
  beforeEach(() => {
    resetEnsuredSynergySlayerMdxTable();
  });

  it("upserts, lists summaries, loads content, and deletes", async () => {
    const db = freshDb();
    await upsertSynergySlayerMdx(db, {
      slug: "critiques/index",
      title: "Synergy Slayer",
      description: "A paper",
      content: "---\ntitle: Synergy Slayer\n---\n\nHello",
    });
    expect(await countSynergySlayerMdx(db)).toBe(1);

    const summaries = await listSynergySlayerMdxSummaries(db);
    expect(summaries).toHaveLength(1);
    expect(summaries[0]).toMatchObject({
      slug: "critiques/index",
      title: "Synergy Slayer",
      description: "A paper",
    });
    expect(summaries[0]).not.toHaveProperty("content");

    const page = await getSynergySlayerMdx(db, "journal/critiques/index.mdx");
    expect(page?.content).toContain("Hello");

    await upsertSynergySlayerMdx(db, {
      slug: "critiques/index",
      title: "Updated",
      description: "A paper",
      content: "---\ntitle: Updated\n---\n\nWorld",
    });
    expect((await getSynergySlayerMdx(db, "critiques/index"))?.title).toBe("Updated");
    expect(await countSynergySlayerMdx(db)).toBe(1);

    await deleteSynergySlayerMdx(db, "critiques/index");
    expect(await getSynergySlayerMdx(db, "critiques/index")).toBeNull();
  });

  it("seeds multiple pages", async () => {
    const db = freshDb();
    const { upserted } = await seedSynergySlayerMdx(db, [
      {
        slug: "critiques/index",
        title: "A",
        description: "",
        content: "a",
      },
      {
        slug: "activism/index",
        title: "B",
        description: "",
        content: "b",
      },
    ]);
    expect(upserted).toBe(2);
    expect(await countSynergySlayerMdx(db)).toBe(2);
  });
});
