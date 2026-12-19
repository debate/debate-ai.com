/**
 * @fileoverview Registered-team pairing invites: the account setting stores
 * the team name, a new pairing for that team invites every participant,
 * emails go out only when an address is available, and unrelated pairings
 * do nothing. Tournament API reads use fixtures — live Tabroom is not called.
 */

import { drizzle } from "drizzle-orm/libsql";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import * as schema from "@/lib/database/schema";
import { freshSchemaClient } from "@/lib/database/__tests__/schema-sql";
import { resetEnsuredPairingInviteTables } from "../ensure-tables";
import { PAIRING_INVITE_CRON } from "../cron";
import { pairingParticipants, sectionHasTeam } from "../pairings";
import { watchPairingInvites } from "../watch";
import type { TournamentsApi } from "../tournaments-api";
import type { RoundSchematicLike } from "../pairings";

let db: ReturnType<typeof drizzle<typeof schema>>;
let signedInAs: string | null = "alex";

vi.mock("@/lib/database/context", () => ({
  getDBFromContext: async () => db,
  getCorpusDBFromContext: async () => db,
}));
vi.mock("@/lib/auth/session", () => ({
  getUserId: async () => signedInAs,
  getUserIdOrUnavailable: async () => signedInAs,
}));

const { GET, PUT } = await import("@/app/api/settings/route");

const put = (body: unknown) =>
  PUT(new Request("https://debate-ai.com/api/settings", { method: "PUT", body: JSON.stringify(body) }) as never);
const get = () => GET(new Request("https://debate-ai.com/api/settings") as never);

const MATCHED: RoundSchematicLike = {
  id: 11,
  name: 3,
  label: "Round 3",
  Event: { abbr: "PF", name: "Public Forum" },
  Sections: {
    "101": {
      id: 101,
      Entries: {
        "1": {
          code: "Westlake SS",
          name: "Simran Suri",
          schoolName: "Westlake High School",
          Students: [
            { first: "Simran", last: "Suri", email: "simran@example.com" },
            { first: "Sam", last: "Shah" },
          ],
        },
        "2": {
          code: "Oak Ridge ML",
          name: "Maximus Lalehparvar",
          schoolName: "Oak Ridge",
          email: "max@example.com",
        },
      },
      Judges: { "9": { first: "Amy", last: "Chen", email: "amy@example.com" } },
    },
  },
};

const UNRELATED: RoundSchematicLike = {
  id: 12,
  name: 3,
  label: "Round 3",
  Event: { abbr: "PF", name: "Public Forum" },
  Sections: {
    "202": {
      id: 202,
      Entries: {
        "1": { code: "Brentwood JG", name: "Jake Gimbel", email: "jake@example.com" },
        "2": { code: "Valley Christian YN", name: "Yohaan Narayanan", email: "yohaan@example.com" },
      },
      Judges: { "8": { first: "Pat", last: "Lee", email: "pat@example.com" } },
    },
  },
};

function apiFor(schematic: RoundSchematicLike): TournamentsApi {
  return {
    async listTournaments() {
      return [{ id: 9, name: "Yale Invitational" }];
    },
    async listPublishedRounds() {
      return [{ id: schematic.id ?? 11, name: schematic.name ?? 3, label: schematic.label ?? null, eventAbbr: "PF", eventName: "Public Forum" }];
    },
    async getRoundSchematic() {
      return schematic;
    },
  };
}

beforeEach(async () => {
  signedInAs = "alex";
  resetEnsuredPairingInviteTables();
  db = drizzle(await freshSchemaClient(), { schema });
  const now = new Date();
  await db.insert(schema.user).values(
    [
      ["alex", "Alex", "alex@example.com"],
      ["simran", "Simran", "simran@example.com"],
    ].map(([id, name, email]) => ({ id, name, email, createdAt: now, updatedAt: now })),
  );
});

describe("/api/settings registeredTeamName", () => {
  it("stores the registered team name", async () => {
    expect((await (await get()).json()).registeredTeamName).toBeNull();
    const saved = await put({ registeredTeamName: "  Westlake SS  " });
    expect(saved.status).toBe(200);
    expect((await saved.json()).registeredTeamName).toBe("Westlake SS");
    expect((await (await get()).json()).registeredTeamName).toBe("Westlake SS");
    const [row] = await db.select().from(schema.userSettings).where(eq(schema.userSettings.userId, "alex"));
    expect(row.registeredTeamName).toBe("Westlake SS");
  });

  it("clears the registered team name", async () => {
    await put({ registeredTeamName: "Westlake SS" });
    expect((await (await put({ registeredTeamName: null })).json()).registeredTeamName).toBeNull();
  });
});

describe("pairing match", () => {
  it("matches the registered team on an entry code and lists every participant", () => {
    const section = MATCHED.Sections!["101"];
    expect(sectionHasTeam(section, "Westlake SS")).toBe(true);
    expect(sectionHasTeam(section, "Brentwood JG")).toBe(false);
    expect(pairingParticipants(section).map((person) => person.name)).toEqual([
      "Simran Suri",
      "Sam Shah",
      "Maximus Lalehparvar",
      "Amy Chen",
    ]);
  });
});

describe("watchPairingInvites", () => {
  it("invites every participant when a new pairing includes the registered team", async () => {
    await put({ registeredTeamName: "Westlake SS" });
    const mailed: string[] = [];
    const result = await watchPairingInvites({
      db,
      api: apiFor(MATCHED),
      mailer: async (mail) => {
        mailed.push(mail.to);
        return true;
      },
    });
    expect(result.pairingsInvited).toBe(1);
    expect(result.participantsInvited).toBe(4);
    const notes = await db.select().from(schema.notifications);
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({
      userId: "simran",
      type: "round_invite",
      body: "Yale Invitational — Round 3",
      link: "/debate",
    });
    const invites = await db.select().from(schema.pairingDebateInvites);
    expect(invites).toHaveLength(1);
  });

  it("emails only participants whose address is available", async () => {
    await put({ registeredTeamName: "Westlake SS" });
    const mailed: string[] = [];
    const result = await watchPairingInvites({
      db,
      api: apiFor(MATCHED),
      mailer: async (mail) => {
        mailed.push(mail.to);
        return true;
      },
    });
    expect(mailed.sort()).toEqual(["amy@example.com", "max@example.com", "simran@example.com"]);
    expect(mailed).not.toContain("sam@example.com");
    expect(result.emailed).toBe(3);
  });

  it("does nothing for a pairing that does not include the registered team", async () => {
    await put({ registeredTeamName: "Westlake SS" });
    const mailed: string[] = [];
    const result = await watchPairingInvites({
      db,
      api: apiFor(UNRELATED),
      mailer: async (mail) => {
        mailed.push(mail.to);
        return true;
      },
    });
    expect(result.pairingsInvited).toBe(0);
    expect(result.participantsInvited).toBe(0);
    expect(mailed).toEqual([]);
    expect(await db.select().from(schema.notifications)).toEqual([]);
    expect(await db.select().from(schema.pairingDebateInvites)).toEqual([]);
  });

  it("does not invite the same pairing twice", async () => {
    await put({ registeredTeamName: "Westlake SS" });
    const api = apiFor(MATCHED);
    const mailer = async () => true;
    await watchPairingInvites({ db, api, mailer });
    const second = await watchPairingInvites({ db, api, mailer });
    expect(second.pairingsInvited).toBe(0);
    expect(await db.select().from(schema.pairingDebateInvites)).toHaveLength(1);
  });
});

describe("pairing invite cron", () => {
  it("is scheduled hourly", () => {
    expect(PAIRING_INVITE_CRON).toBe("20 * * * *");
  });
});
