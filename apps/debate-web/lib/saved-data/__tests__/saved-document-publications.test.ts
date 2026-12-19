/** @fileoverview Publication details (`document_metadata`) in the documents download and Restore, against in-memory SQLite. */
import { createClient } from "@libsql/client";
import { eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { describe, expect, it } from "vite-plus/test";
import * as schema from "../../database/schema";
import { applySchema } from "../../database/__tests__/schema-sql";
import { documentMetadata, documents, researchPublishers, user } from "../../database/schema";
import { exportAllOwnSavedData, exportOwnSavedItem, exportOwnSavedKind } from "../saved-data-items";
import { restoreOwnSavedData } from "../saved-data-restore";
import {
  hasPublicationDetails,
  isMissingPublicationTable,
  publisherSlugFromHref,
  readOwnDocumentPublications,
  restoreDocumentPublication,
} from "../saved-document-publications";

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

describe("restoring publication details", () => {
  const exported = {
    publisher: { name: "Lab Briefs", href: "/research/publishers/lab-briefs" },
    researchGroup: "Lab HS",
    students: ["Ada", "Grace"],
    years: "2025–2026",
    publishedOn: "2026-11-01",
    summary: "Tariffs aff.",
    updatedAt: NOW.toISOString(),
  };
  const LATER = new Date("2026-12-14T08:00:00Z");
  const metadataOf = async (db: Awaited<ReturnType<typeof freshDb>>["db"], documentId: number) =>
    (await db.select().from(documentMetadata).where(eq(documentMetadata.documentId, documentId)))[0];

  it("reads a publisher slug only out of a publisher page link", () => {
    expect(publisherSlugFromHref("/research/publishers/lab-briefs")).toBe("lab-briefs");
    expect(publisherSlugFromHref("/research/publishers/caf%C3%A9")).toBe("café");
    expect(publisherSlugFromHref("/research/publishers/")).toBeNull();
    expect(publisherSlugFromHref("/research/publishers/a/b")).toBeNull();
    expect(publisherSlugFromHref("/research/publishers/%E0%A4%A")).toBeNull();
    expect(publisherSlugFromHref("https://evil.example/research/publishers/lab-briefs")).toBeNull();
    expect(publisherSlugFromHref(42)).toBeNull();
  });

  it("writes the details back under a publisher the restorer runs", async () => {
    const { db, plain } = await freshDb();
    expect(await restoreDocumentPublication(db, "me", plain, exported, LATER)).toEqual({ written: true });
    expect(await metadataOf(db, plain)).toMatchObject({
      publisherId: "p-lab",
      researchGroup: "Lab HS",
      students: JSON.stringify(["Ada", "Grace"]),
      years: "2025–2026",
      publishedOn: "2026-11-01",
      summary: "Tariffs aff.",
      updatedAt: LATER,
    });
  });

  it("leaves out a publisher the restorer doesn't run, and says so", async () => {
    const { db, theirs } = await freshDb();
    const [copy] = await db.insert(documents).values({ title: "Ann's copy", userId: "ann", content: "<p>d</p>" }).returning({ id: documents.id });
    const outcome = await restoreDocumentPublication(db, "ann", copy.id, exported, LATER);
    expect(outcome).toEqual({
      written: true,
      leftOut: "Restored without its publisher, Lab Briefs: you can only publish under a publisher you run. Pick one in Edit details.",
    });
    expect(await metadataOf(db, copy.id)).toMatchObject({ publisherId: null, summary: "Tariffs aff." });
    // Details a document already has are never overwritten.
    expect(await restoreDocumentPublication(db, "ann", theirs, { ...exported, publisher: null }, LATER)).toEqual({ written: false });
    expect(await metadataOf(db, theirs)).toMatchObject({ summary: "Secret" });

    const { db: other, plain } = await freshDb();
    const gone = await restoreDocumentPublication(other, "me", plain, { publisher: { name: "Lab Briefs", href: "/research/publishers/missing" } }, LATER);
    expect(gone).toEqual({ written: false, leftOut: expect.stringContaining("Restored without its publisher, Lab Briefs") });
    expect(await metadataOf(other, plain)).toBeUndefined();
  });

  it("writes nothing for missing, blank or invalid details", async () => {
    const { db, plain } = await freshDb();
    expect(await restoreDocumentPublication(db, "me", plain, undefined, LATER)).toEqual({ written: false });
    expect(await restoreDocumentPublication(db, "me", plain, { publisher: null, researchGroup: "  ", students: [] }, LATER)).toEqual({ written: false });
    expect(await restoreDocumentPublication(db, "me", plain, "nope", LATER)).toEqual({ written: false, leftOut: expect.stringContaining("aren't valid") });
    expect(await restoreDocumentPublication(db, "me", plain, { publishedOn: "Nov 1" }, LATER)).toEqual({ written: false, leftOut: expect.stringContaining("aren't valid") });
    expect(await metadataOf(db, plain)).toBeUndefined();
  });

  it("creates the publication tables on a database that doesn't have them yet", async () => {
    const { db, plain } = await freshDb();
    await db.run(sql`DROP TABLE document_metadata`);
    expect(await restoreDocumentPublication(db, "me", plain, { ...exported, publisher: null }, LATER)).toEqual({ written: true });
    expect(await metadataOf(db, plain)).toMatchObject({ researchGroup: "Lab HS" });
  });

  it("round-trips through Download everything and Restore, without touching a document still in the account", async () => {
    const { db, mine } = await freshDb();
    const file = JSON.parse((await exportAllOwnSavedData(db, "me", NOW)).body);
    await db.delete(documents).where(eq(documents.id, mine));

    const report = await restoreOwnSavedData(db, "me", file.docs.map((doc: Record<string, unknown>) => ({ kind: "docs", doc })), { now: LATER });
    expect(report.restored.docs).toBe(1);
    expect(report.skipped).toEqual([{ kind: "docs", title: "Plain file", reason: "Already in your account." }]);
    const [restored] = await db.select().from(documents).where(eq(documents.title, "Published brief"));
    expect(await readOwnDocumentPublications(db, "me", [restored.id])).toEqual(
      new Map([[restored.id, { ...exported, updatedAt: LATER.toISOString() }]]),
    );
  });

  it("reports a publisher left out next to the restored document", async () => {
    const { db } = await freshDb();
    const report = await restoreOwnSavedData(db, "ann", [{ kind: "docs", doc: { title: "Copied brief", content: "<p>x</p>", publication: exported } }], { now: LATER });
    expect(report.restored.docs).toBe(1);
    expect(report.skipped).toEqual([{ kind: "docs", title: "Copied brief (publication details)", reason: expect.stringContaining("Lab Briefs") }]);
  });
});
