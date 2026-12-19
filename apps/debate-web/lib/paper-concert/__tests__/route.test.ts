/**
 * @fileoverview `/api/admin/paper-concert`: staff-only, stores the Google Doc
 * URLs, and runs check / ingest against a stubbed QwkSearch client.
 */
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import * as schema from "@/lib/database/schema";
import { resetEnsuredSynergySlayerMdxTable } from "@/lib/synergy-slayer-mdx/store";
import { resetEnsuredPaperConcertTable } from "../store";

let db: ReturnType<typeof drizzle<typeof schema>>;
let staff = { canEditContent: true };

vi.mock("@/lib/database/context", () => ({
  getDBFromContext: async () => db,
  getCloudflareContext: () => undefined,
}));
vi.mock("@/lib/auth/admin", () => ({ getStaffAccess: async () => staff }));
vi.mock("@/lib/env", () => ({ getEnv: () => undefined }));
vi.mock("@debate-ai/qwksearch/lib/connect", () => ({ qwksearchOrigin: () => "https://qwk.test" }));
vi.mock("@/lib/qwksearch/api-client", () => ({
  qwkSearchClient: () => ({
    search: async () => [],
    article: async (url: string) => ({
      url,
      html: `<p>Abstract. Enough words here to pass the extractor floor for a paper scrape in tests of the concert job. Competitive debate trains advocates to test proposals against one another before an audience that has to decide, and this fixture repeats that claim so the scrape clears the eighty-word floor.</p>
<p>Introduction</p>
<p>This introduction paragraph is long enough that the scraped Google Doc clears the eighty word minimum the concert uses when QwkSearch returns extractor HTML for a stored Google Doc URL.</p>
<p>References</p>
<p>Albert, Michael. Looking Back. 1998.</p>`,
    }),
  }),
}));

function freshDb() {
  resetEnsuredPaperConcertTable();
  resetEnsuredSynergySlayerMdxTable();
  const client = createClient({ url: ":memory:" });
  return drizzle(client, { schema });
}

describe("paper-concert admin route", () => {
  beforeEach(() => {
    db = freshDb();
    staff = { canEditContent: true };
  });

  it("forbids callers who cannot edit content", async () => {
    staff = { canEditContent: false };
    const { GET } = await import("@/app/api/admin/paper-concert/route");
    const res = await GET();
    expect(res.status).toBe(403);
  });

  it("lists the stored Google Doc URLs", async () => {
    const { GET } = await import("@/app/api/admin/paper-concert/route");
    const res = await GET();
    expect(res.status).toBe(200);
    const body = (await res.json()) as { docs: Array<{ id: string; url: string }> };
    expect(body.docs).toHaveLength(2);
    expect(body.docs.map((doc) => doc.url).join(" ")).toContain("docs.google.com/document/d/");
  });

  it("checks for updates through QwkSearch", async () => {
    const { POST } = await import("@/app/api/admin/paper-concert/route");
    const res = await POST(
      new NextRequest("https://debate.test/api/admin/paper-concert", {
        method: "POST",
        body: JSON.stringify({ action: "check", paperId: "critiques" }),
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      docs: Array<{ id: string; lastStatus: string; lastWordCount: number; lastError: string | null }>;
    };
    const critiques = body.docs.find((doc) => doc.id === "critiques")!;
    expect(critiques.lastError).toBeNull();
    expect(critiques.lastWordCount).toBeGreaterThan(20);
    expect(["updated", "unchanged"]).toContain(critiques.lastStatus);
  });
});
