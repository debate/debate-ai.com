/**
 * @fileoverview `/api/caselist-documents` against a real SQLite database.
 *
 * The route used to match school and team with drizzle's `ilike`, which
 * compiles to Postgres' `ILIKE`. D1 rejects that as a syntax error, so every
 * team page's documents request came back as a 500.
 */

import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import * as schema from "@/lib/database/schema";
import { caselistDocuments } from "@/lib/database/schema";
import { applySchema } from "@/lib/database/__tests__/schema-sql";

let db: ReturnType<typeof drizzle<typeof schema>>;

vi.mock("@/lib/database/context", () => ({
  getDBFromContext: async () => db,
  getCorpusDBFromContext: async () => db,
  // No CARD_TEXT bucket: document HTML is read from D1 as stored.
  getCloudflareContext: () => undefined,
}));

const { GET } = await import("@/app/api/caselist-documents/route");

/** A document row shaped like the caselist sync's output. */
function doc(overrides: Partial<typeof caselistDocuments.$inferInsert> = {}) {
  return {
    id: 1,
    pathHash: "h1",
    caselistSlug: "hspolicy26",
    caselistLabel: "HS Policy 2025-26",
    school: "Monte Vista HS Independent",
    team: "Balaji & Muthuraman",
    side: "Aff",
    fileName: "1AC.docx",
    archivePath: "hspolicy26/Monte Vista HS Independent/Balaji & Muthuraman/1AC.docx",
    html: "<p>1AC</p>",
    ...overrides,
  };
}

/** Calls the route with the given query string. */
async function get(query: string) {
  const res = await GET(new Request(`https://d.ebate.app/api/caselist-documents?${query}`));
  return { status: res.status, body: await res.json() };
}

describe("GET /api/caselist-documents", () => {
  beforeEach(async () => {
    const client = createClient({ url: ":memory:" });
    await applySchema(client);
    db = drizzle(client, { schema });
    await db.insert(caselistDocuments).values([
      doc(),
      doc({ id: 2, pathHash: "h2", team: "Other Team", fileName: "1NC.docx" }),
    ]);
  });

  it("finds a team's documents instead of failing on SQLite", async () => {
    const { status, body } = await get(
      "school=Monte+Vista+HS+Independent&team=Balaji+%26+Muthuraman&limit=50",
    );
    expect(status).toBe(200);
    expect(body.total).toBe(1);
    expect(body.documents.map((d: { id: number }) => d.id)).toEqual([1]);
  });

  it("matches school and team case-insensitively", async () => {
    const { body } = await get("school=monte+vista+hs+independent&team=BALAJI+%26+MUTHURAMAN");
    expect(body.total).toBe(1);
  });

  it("filters by team alone", async () => {
    const { body } = await get("team=other+team");
    expect(body.documents.map((d: { id: number }) => d.id)).toEqual([2]);
  });

  it("does not treat the value as a LIKE pattern", async () => {
    const { body } = await get("school=Monte%25");
    expect(body.total).toBe(0);
  });

  it("searches the NOCASE school and team indexes instead of scanning", async () => {
    const client = createClient({ url: ":memory:" });
    await applySchema(client);
    const plan = async (query: string) =>
      (await client.execute(`EXPLAIN QUERY PLAN ${query}`)).rows.map((row) => String(row.detail)).join(" ");
    const schoolAndTeam = await plan(
      `select id from caselist_documents where school = 'Liberty North' COLLATE NOCASE and team = 'Team' COLLATE NOCASE order by ingested_at desc limit 50`,
    );
    expect(schoolAndTeam).toMatch(/idx_caselist_documents_(school|team)_nocase/);
    expect(schoolAndTeam).not.toContain("SCAN caselist_documents");
    expect(await plan(`select count(*) from caselist_documents where school = 'Liberty North' COLLATE NOCASE`)).toContain(
      "idx_caselist_documents_school_nocase",
    );
  });

  it("requires a school or a team", async () => {
    expect((await get("limit=5")).status).toBe(400);
  });

  it("returns one stored speech doc by id for FIAT full-debate opens", async () => {
    const { status, body } = await get("id=1");
    expect(status).toBe(200);
    expect(body.document).toMatchObject({ id: 1, fileName: "1AC.docx", html: "<p>1AC</p>" });
    expect((await get("id=999")).status).toBe(404);
    expect((await get("id=nope")).status).toBe(400);
  });
});
