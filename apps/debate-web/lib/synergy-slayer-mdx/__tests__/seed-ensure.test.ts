/**
 * @fileoverview Auto-seed must fill journal slugs that D1 is missing. Paper
 * concert writes only the two Google Doc papers, so a count>0 skip left the
 * other papers as frontmatter stubs with no body.
 */
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { beforeEach, describe, expect, it } from "vite-plus/test";
import * as schema from "@/lib/database/schema";
import { ensureSynergySlayerMdxSeeded, resetSynergySlayerSeedCache, synergySlayerSeedPages } from "../seed";
import {
  countSynergySlayerMdx,
  getSynergySlayerMdx,
  resetEnsuredSynergySlayerMdxTable,
  upsertSynergySlayerMdx,
} from "../store";

const REPORTED_SLUG = "intrinsicness/general-process-states-and-consultation";
const REPORTED_BODY = "We Defend the General Process";

function freshDb() {
  resetEnsuredSynergySlayerMdxTable();
  const client = createClient({ url: ":memory:" });
  return drizzle(client, { schema });
}

describe("ensureSynergySlayerMdxSeeded", () => {
  beforeEach(() => {
    resetEnsuredSynergySlayerMdxTable();
    resetSynergySlayerSeedCache();
  });

  it("loads every seed page into an empty table, including the reported article", async () => {
    const db = freshDb();
    const pages = await synergySlayerSeedPages();
    const result = await ensureSynergySlayerMdxSeeded(db);
    expect(result).toEqual({ upserted: pages.length, seeded: true });
    expect(await countSynergySlayerMdx(db)).toBe(pages.length);
    const article = await getSynergySlayerMdx(db, REPORTED_SLUG);
    expect(article?.content).toContain(REPORTED_BODY);
  });

  it("fills missing papers without overwriting a Paper concert row", async () => {
    const db = freshDb();
    await upsertSynergySlayerMdx(db, {
      slug: "critiques/01-concerned-reader-standard",
      title: "Concert title",
      description: "Concert description",
      content: "---\ntitle: Concert title\n---\n\nConcert body kept",
    });

    const pages = await synergySlayerSeedPages();
    const result = await ensureSynergySlayerMdxSeeded(db);
    expect(result.seeded).toBe(false);
    expect(result.upserted).toBe(pages.length - 1);
    expect(await countSynergySlayerMdx(db)).toBe(pages.length);

    const kept = await getSynergySlayerMdx(db, "critiques/01-concerned-reader-standard");
    expect(kept?.title).toBe("Concert title");
    expect(kept?.content).toContain("Concert body kept");

    const article = await getSynergySlayerMdx(db, REPORTED_SLUG);
    expect(article?.content).toContain(REPORTED_BODY);
    expect(await getSynergySlayerMdx(db, "activism/index")).not.toBeNull();
    expect(await getSynergySlayerMdx(db, "collective-consciousness/01-introduction")).not.toBeNull();
  });

  it("is a no-op when every seed slug is already present", async () => {
    const db = freshDb();
    await ensureSynergySlayerMdxSeeded(db);
    await upsertSynergySlayerMdx(db, {
      slug: REPORTED_SLUG,
      title: "Edited after seed",
      description: "Edited",
      content: "---\ntitle: Edited after seed\n---\n\nEdited body",
    });
    expect(await ensureSynergySlayerMdxSeeded(db)).toEqual({ upserted: 0, seeded: false });
    expect((await getSynergySlayerMdx(db, REPORTED_SLUG))?.content).toContain("Edited body");
  });
});
