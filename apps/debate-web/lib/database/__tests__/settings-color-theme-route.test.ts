/**
 * @fileoverview `/api/settings` `colorTheme` GET/PUT with a custom
 * theme id, against a real SQLite database.
 */

import { drizzle } from "drizzle-orm/libsql";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import * as schema from "@/lib/database/schema";
import { freshSchemaClient } from "@/lib/database/__tests__/schema-sql";

let db: ReturnType<typeof drizzle<typeof schema>>;
let signedInAs: string | null = "user-1";

vi.mock("@/lib/database/context", () => ({ getDBFromContext: async () => db,
  getCorpusDBFromContext: async () => db }));
vi.mock("@/lib/auth/session", () => ({
  getUserId: async () => signedInAs,
  getUserIdOrUnavailable: async () => signedInAs,
}));

const { GET, PUT } = await import("@/app/api/settings/route");

function put(body: unknown) {
  return PUT(
    new Request("https://d.ebate.app/api/settings", {
      method: "PUT",
      body: typeof body === "string" ? body : JSON.stringify(body),
    }) as never,
  );
}

const get = () => GET(new Request("https://d.ebate.app/api/settings") as never);

const CUSTOM = "custom-ocean-0123456789";

describe("/api/settings colorTheme", () => {
  beforeEach(async () => {
    signedInAs = "user-1";
    db = drizzle(await freshSchemaClient(), { schema });
    const now = new Date();
    await db.insert(schema.user).values(
      ["user-1", "user-2"].map((id) => ({ id, name: id, email: `${id}@example.com`, createdAt: now, updatedAt: now })),
    );
  });

  it("saves a custom theme id and returns it", async () => {
    const res = await put({ colorTheme: CUSTOM });
    expect(res.status).toBe(200);
    expect((await res.json()).colorTheme).toBe(CUSTOM);
    expect((await (await get()).json()).colorTheme).toBe(CUSTOM);
  });

  it("rejects a malformed id without writing", async () => {
    await put({ colorTheme: CUSTOM });
    expect((await put({ colorTheme: "custom-<b>" })).status).toBe(400);
    expect((await (await get()).json()).colorTheme).toBe(CUSTOM);
  });

  it("keeps each user's theme separate", async () => {
    await put({ colorTheme: CUSTOM });
    signedInAs = "user-2";
    expect((await (await get()).json()).colorTheme).toBe("nature");
  });

  it("rejects signed-out writes", async () => {
    signedInAs = null;
    expect((await put({ colorTheme: CUSTOM })).status).toBe(401);
  });
});
