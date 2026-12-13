/** @fileoverview Publication details (`document_metadata`) in the documents download, against in-memory SQLite. */
import { createClient } from "@libsql/client";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { describe, expect, it } from "vitest";
import * as schema from "../../database/schema";
import { applySchema } from "../../database/__tests__/schema-sql";
import { documentMetadata, documents, researchPublishers, user } from "../../database/schema";
import { exportAllOwnSavedData, exportOwnSavedItem, exportOwnSavedKind } from "../saved-data-items";
import { hasPublicationDetails, isMissingPublicationTable, readOwnDocumentPublications } from "../saved-document-publications";

const NOW = new Date("2026-12-13T12:00:00Z");

async function freshDb() {
  const client = createClient({ url: ":memory:" });
  await applySchema(client);
  const db = drizzle(client, { schema });
  const row = (id: string) => ({ id, name: id, email: `${id}@example.com`, createdAt: new Date("2024-09-01"), updatedAt: new Date("2024-09-01") });
  await db.insert(user).values([row("me"), row("ann")]);
  await db.insert(researchPublishers).values({
    id: "p-lab",
    ownerId: "me",
    name: "Lab Briefs",
    slug: "lab-briefs",
    createdAt: NOW,
    updatedAt: NOW,
  });
  const [mine, plain, theirs] = await db
    .insert(documents)
    .values([
      { title: "Published brief", userId: "me", content: "<p>a</p>" },
      { title: "Plain file", userId: "me", content: "<p>b</p>" },
      { title: "Ann's brief", userId: "ann", content: "<p>c</p>" },
    ])
    .returning({ id: documents.id });
  await db.insert(documentMetadata).values([
    {
      documentId: mine.id,
      publisherId: "p-lab",
      researchGroup: "Lab HS",
      students: JSON.stringify(["Ada", "Grace"]),
      years: "2025–2026",
      publishedOn: "2026-11-01",
      summary: "Tariffs aff.",
      updatedAt: NOW,
    },
    { documentId: theirs.id, researchGroup: "Ann's lab", summary: "Secret", updatedAt: NOW },
  ]);
  return { db, mine: mine.id, plain: plain.id, theirs: theirs.id };
}

describe("document publication details", () => {
  it("reads the caller's own details with the publisher's name and page link, never another account's", async () => {
    const { db, mine, plain, theirs } = await freshDb();
    const found = await readOwnDocumentPublications(db, "me", [mine, plain, theirs]);
    expect([...found.keys()]).toEqual([mine]);
    expect(found.get(mine)).toEqual({
      publisher: { name: "Lab Briefs", href: "/research/publishers/lab-briefs" },
      researchGroup: "Lab HS",
      students: ["Ada", "Grace"],
      years: "2025–2026",
      publishedOn: "2026-11-01",
      summary: "Tariffs aff.",
      updatedAt: NOW.toISOString(),
    });
    expect(JSON.stringify([...found.values()])).not.toContain("p-lab");
    expect((await readOwnDocumentPublications(db, "ann", [mine])).size).toBe(0);
    expect((await readOwnDocumentPublications(db, "me", [])).size).toBe(0);
  });

  it("drops a deleted publisher to null and leaves all-blank rows out", async () => {
    const { db, mine, plain } = await freshDb();
    await db.insert(documentMetadata).values({ documentId: plain, updatedAt: NOW });
    await db.run(sql`DELETE FROM research_publishers`);
    const found = await readOwnDocumentPublications(db, "me", [mine, plain]);
    expect(found.get(mine)?.publisher).toBeNull();
    expect(found.has(plain)).toBe(false);
  });

  it("reads a database without the publication tables as nothing saved", async () => {
    const { db, mine } = await freshDb();
    await db.run(sql`DROP TABLE document_metadata`);
    expect((await readOwnDocumentPublications(db, "me", [mine])).size).toBe(0);
    const file = await exportOwnSavedItem(db, "me", "docs", mine);
    expect(JSON.parse(file!.body)).not.toHaveProperty("publication");
  });

  it("recognises missing-table errors, including wrapped ones", () => {
    expect(isMissingPublicationTable(new Error("no such table: document_metadata"))).toBe(true);
    expect(isMissingPublicationTable({ message: "Failed query", cause: new Error('no such table: "research_publishers"') })).toBe(true);
    expect(isMissingPublicationTable(new Error("no such table: documents"))).toBe(false);
    expect(isMissingPublicationTable(null)).toBe(false);
  });

  it("counts only a row that says something", () => {
    const blank = { publisher: null, researchGroup: "", students: [], years: "", publishedOn: "", summary: "", updatedAt: null };
    expect(hasPublicationDetails(blank)).toBe(false);
    expect(hasPublicationDetails({ ...blank, students: ["Ada"] })).toBe(true);
    expect(hasPublicationDetails({ ...blank, publishedOn: "2026-01-01" })).toBe(true);
  });

  it("carries `publication` in the single-file, documents and Download everything exports", async () => {
    const { db, mine, plain } = await freshDb();
    const single = JSON.parse((await exportOwnSavedItem(db, "me", "docs", mine))!.body);
    expect(single.publication).toMatchObject({ publisher: { name: "Lab Briefs" }, summary: "Tariffs aff." });
    expect(JSON.parse((await exportOwnSavedItem(db, "me", "docs", plain))!.body)).not.toHaveProperty("publication");

    const kind = JSON.parse((await exportOwnSavedKind(db, "me", "docs", NOW)).body);
    const byTitle = Object.fromEntries(kind.docs.map((d: { title: string; publication?: unknown }) => [d.title, d.publication]));
    expect(Object.keys(byTitle).sort()).toEqual(["Plain file", "Published brief"]);
    expect(byTitle["Published brief"]).toMatchObject({ researchGroup: "Lab HS" });
    expect(byTitle["Plain file"]).toBeUndefined();

    const all = JSON.parse((await exportAllOwnSavedData(db, "me", NOW)).body);
    expect(all.docs).toEqual(kind.docs);
    expect(JSON.stringify(all)).not.toContain("Secret");
  });
});
