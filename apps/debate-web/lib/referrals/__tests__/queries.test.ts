/**
 * @fileoverview Referral code minting, claim guards, and the subscribe redeem
 * that credits both wallets once.
 */

import { createClient } from "@libsql/client";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { freshSchemaDb } from "@/lib/database/__tests__/schema-sql";
import * as schema from "@/lib/database/schema";
import { REFERRAL_REWARD_CENTS, REFERRAL_WELCOME_CENTS } from "../constants";
import { resetEnsuredReferralTables, REFERRALS_DDL } from "../ensure-tables";
import {
  claimReferralCode,
  getOrCreateReferralCode,
  getReferralSummary,
  redeemReferralOnSubscribe,
  ReferralActionError,
} from "../queries";

type Db = Awaited<ReturnType<typeof freshSchemaDb>>;

let db: Db;

async function seedUser(id: string, email = `${id}@example.com`, isAnonymous = false) {
  const now = new Date();
  await db.insert(schema.user).values({
    id,
    name: id,
    email,
    isAnonymous,
    createdAt: now,
    updatedAt: now,
  });
}

beforeEach(async () => {
  resetEnsuredReferralTables();
  db = await freshSchemaDb();
  await seedUser("alice");
  await seedUser("bob");
  await seedUser("carol");
});

describe("REFERRALS_DDL", () => {
  it("creates the referral tables on an empty database", async () => {
    const client = createClient({ url: ":memory:" });
    // The DDL references `user`, so create a stub first.
    await client.execute(
      `CREATE TABLE "user" ("id" text PRIMARY KEY NOT NULL, "name" text NOT NULL, "email" text NOT NULL)`,
    );
    for (const statement of REFERRALS_DDL) await client.execute(statement);
    const codes = await client.execute(`SELECT name FROM sqlite_master WHERE name = 'referral_codes'`);
    const rows = await client.execute(`SELECT name FROM sqlite_master WHERE name = 'referrals'`);
    expect(codes.rows.length).toBe(1);
    expect(rows.rows.length).toBe(1);
  });
});

describe("getOrCreateReferralCode", () => {
  it("mints a stable code per account", async () => {
    const first = await getOrCreateReferralCode(db, "alice");
    const again = await getOrCreateReferralCode(db, "alice");
    expect(again).toBe(first);
    expect(first).toMatch(/^[A-Z2-9]{8}$/);
  });

  it("refuses guest accounts", async () => {
    await seedUser("guest", "guest@example.com", true);
    await expect(getOrCreateReferralCode(db, "guest")).rejects.toBeInstanceOf(ReferralActionError);
  });
});

describe("claimReferralCode", () => {
  it("links the friend to the referrer and refuses self-referral", async () => {
    const code = await getOrCreateReferralCode(db, "alice");
    await expect(claimReferralCode(db, "alice", code)).rejects.toMatchObject({ status: 400 });

    const claimed = await claimReferralCode(db, "bob", code.toLowerCase());
    expect(claimed).toEqual({ code, status: "pending" });
    expect(await claimReferralCode(db, "bob", code)).toEqual({ code, status: "pending" });
  });

  it("refuses a second referrer for the same friend", async () => {
    const alice = await getOrCreateReferralCode(db, "alice");
    const carol = await getOrCreateReferralCode(db, "carol");
    await claimReferralCode(db, "bob", alice);
    await expect(claimReferralCode(db, "bob", carol)).rejects.toMatchObject({ status: 409 });
  });
});

describe("redeemReferralOnSubscribe", () => {
  it("credits both wallets once when the friend activates Pro", async () => {
    const code = await getOrCreateReferralCode(db, "alice");
    await claimReferralCode(db, "bob", code);

    expect(await redeemReferralOnSubscribe(db, "bob")).toBe(true);
    expect(await redeemReferralOnSubscribe(db, "bob")).toBe(false);

    const aliceWallet = await db.select().from(schema.wallets).where(eq(schema.wallets.userId, "alice"));
    const bobWallet = await db.select().from(schema.wallets).where(eq(schema.wallets.userId, "bob"));
    expect(aliceWallet[0]?.balanceCents).toBe(REFERRAL_REWARD_CENTS);
    expect(bobWallet[0]?.balanceCents).toBe(REFERRAL_WELCOME_CENTS);

    const ledger = await db.select().from(schema.walletTransactions);
    expect(ledger.map((row) => row.kind).sort()).toEqual(["referral_reward", "referral_welcome"]);

    const summary = await getReferralSummary(db, "alice");
    expect(summary).toMatchObject({
      earnedCents: REFERRAL_REWARD_CENTS,
      pendingCount: 0,
      rewardedCount: 1,
    });
  });
});
