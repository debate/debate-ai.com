/**
 * @fileoverview `GET /api/settings/saved-data?export=practiceDebates` (the
 * Practice Debates account download) against a real SQLite database: sign-in
 * required, only the caller's lists in the file, and a file even with nothing
 * saved. What each list holds is covered in `saved-practice-debates.test.ts`.
 */

import { drizzle } from "drizzle-orm/libsql";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import * as schema from "@/lib/database/schema";
import { freshSchemaClient } from "@/lib/database/__tests__/schema-sql";

let db: ReturnType<typeof drizzle<typeof schema>>;
let signedInAs: string | null = "user-1";

vi.mock("@/lib/database/context", () => ({ getDBFromContext: async () => db,
  getCorpusDBFromContext: async () => db }));
vi.mock("@/lib/auth/session", () => ({
  getUserIdOrUnavailable: async () => signedInAs,
  getSessionOrUnavailable: async () => (signedInAs ? { user: { id: signedInAs, name: "Ada" } } : null),
}));

const { GET } = await import("@/app/api/settings/saved-data/route");

const get = (link: string) => GET(new NextRequest(`http://localhost${link}`));
const LINK = "/api/settings/saved-data?export=practiceDebates";

describe("GET /api/settings/saved-data?export=practiceDebates", () => {
  beforeEach(async () => {
    signedInAs = "user-1";
    db = drizzle(await freshSchemaClient(), { schema });
    const now = new Date();
    await db.insert(schema.user).values(["user-1", "user-2"].map((id) => ({ id, name: id, email: `${id}@example.com`, createdAt: now, updatedAt: now })));
    const note = { topicKey: "k", topicText: "Tariffs", format: "Policy", source: "2025-26 Policy", kind: "evidence", body: "" };
    await db.insert(schema.topicNotes).values([
      { ...note, id: "n1", userId: "user-1", title: "My heg card" },
      { ...note, id: "n2", userId: "user-2", title: "Their private note" },
    ]);
  });

  it("rejects a signed-out caller", async () => {
    signedInAs = null;
    expect((await get(LINK)).status).toBe(401);
  });

  it("downloads only the caller's Practice Debates lists as an attachment", async () => {
    const res = await get(LINK);
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Disposition")).toMatch(/^attachment; filename="debate-ai-practice-debates-\d{4}-\d{2}-\d{2}\.json"$/);
    const file = await res.json();
    expect(file.moreSavedWork.topicNotes).toEqual([expect.objectContaining({ id: "n1", title: "My heg card" })]);
    expect(file).toMatchObject({ drills: [], onlineDebates: [], truncated: [] });
    expect(JSON.stringify(file)).not.toContain("Their private note");
  });

  it("still gives a file to someone with nothing saved", async () => {
    signedInAs = "user-3";
    const file = await (await get(LINK)).json();
    expect(file.moreSavedWork).toEqual({ topicNotes: [], topicSignups: [], topicSquads: [], rebuttalDrills: [], practiceProfile: [], judgePoolListing: [], practiceChallenges: [], judgeHireRequests: [], rebuttalRedos: [] });
  });
});
