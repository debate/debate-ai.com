/** @fileoverview Pending wiki-partner Debater Level XP grants against in-memory SQLite. */
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { describe, expect, it } from "vite-plus/test";
import * as schema from "../../database/schema";
import { applySchema } from "../../database/__tests__/schema-sql";
import { user } from "../../database/schema";
import {
  claimDebaterXpGrants,
  grantWikiTeamCardXp,
  listClaimableDebaterXpGrants,
  WIKI_CARD_SYNCED_KIND,
  WIKI_TEAM_SYNC_SOURCE,
} from "../grants";
import { resetEnsuredDebaterXpGrantTables } from "../ensure-tables";

async function freshDb() {
  resetEnsuredDebaterXpGrantTables();
  const client = createClient({ url: ":memory:" });
  await applySchema(client);
  const db = drizzle(client, { schema });
  await db.insert(user).values({
    id: "u1",
    name: "Alex Kim",
    email: "alex@example.com",
    emailVerified: false,
    createdAt: new Date("2024-09-01"),
    updatedAt: new Date("2024-09-01"),
  });
  return db;
}

describe("grantWikiTeamCardXp", () => {
  it("inserts one grant per partner and is idempotent per page", async () => {
    const db = await freshDb();
    const first = await grantWikiTeamCardXp(db, {
      pageId: "hspf25/Harker/KiLe",
      school: "Harker",
      teamLabel: "Harker Kim & Lee",
      debaters: ["Kim", "Lee"],
      citeCount: 3,
    });
    expect(first).toBe(2);

    const again = await grantWikiTeamCardXp(db, {
      pageId: "hspf25/Harker/KiLe",
      school: "Harker",
      teamLabel: "Harker Kim & Lee",
      debaters: ["Kim", "Lee"],
      citeCount: 3,
    });
    expect(again).toBe(0);

    const claimable = await listClaimableDebaterXpGrants(db, "Alex Kim");
    expect(claimable).toHaveLength(1);
    expect(claimable[0]).toMatchObject({
      source: WIKI_TEAM_SYNC_SOURCE,
      activityKind: WIKI_CARD_SYNCED_KIND,
      xp: 1,
      recipientNameKey: "kim",
    });
  });

  it("skips pages with no wiki cites", async () => {
    const db = await freshDb();
    expect(
      await grantWikiTeamCardXp(db, {
        pageId: "hspf25/Harker/KiLe",
        school: "Harker",
        teamLabel: "Harker Kim & Lee",
        debaters: ["Kim", "Lee"],
        citeCount: 0,
      }),
    ).toBe(0);
  });
});

describe("claimDebaterXpGrants", () => {
  it("marks matching grants claimed for the signed-in user", async () => {
    const db = await freshDb();
    await grantWikiTeamCardXp(db, {
      pageId: "hspf25/Harker/KiLe",
      school: "Harker",
      teamLabel: "Harker Kim & Lee",
      debaters: ["Kim", "Lee"],
      citeCount: 1,
    });
    const pending = await listClaimableDebaterXpGrants(db, "Alex Kim");
    const claimed = await claimDebaterXpGrants(
      db,
      "u1",
      "Alex Kim",
      pending.map((g) => g.id),
    );
    expect(claimed).toHaveLength(1);
    expect(await listClaimableDebaterXpGrants(db, "Alex Kim")).toEqual([]);
  });
});
