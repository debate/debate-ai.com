/**
 * @fileoverview Referral code minting, claim guards, and the subscribe redeem
 * that credits both wallets once — only after a past-trial charge, and under
 * the per-referrer / monthly caps.
 */

import { createClient } from "@libsql/client";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { freshSchemaDb } from "@/lib/database/__tests__/schema-sql";
import * as schema from "@/lib/database/schema";
import { PLANS } from "@debate-ai/webview/lib/stripe/plans";
import {
  REFERRAL_DISTRIBUTION_PER_SUCCESS_CENTS,
  REFERRAL_MAX_REWARDS_PER_REFERRER,
  REFERRAL_MONTHLY_DISTRIBUTION_CAP_CENTS,
  REFERRAL_REWARD_CENTS,
  REFERRAL_WELCOME_CENTS,
} from "../constants";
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

const PRO = PLANS.find((plan) => plan.id === "pro-vip")!;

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

async function seedSubscription(userId: string, status: string, subscriptionId = `sub_${userId}`) {
  const now = new Date();
  await db.insert(schema.stripeSubscriptions).values({
    subscriptionId,
    userId,
    customerId: `cus_${userId}`,
    priceId: PRO.priceId,
    plan: PRO.id,
    status,
    currentPeriodEnd: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
    cancelAtPeriodEnd: false,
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

  it("does not award while the friend is still trialing", async () => {
    const code = await getOrCreateReferralCode(db, "alice");
    await seedSubscription("bob", "trialing");
    const claimed = await claimReferralCode(db, "bob", code);
    expect(claimed).toEqual({ code, status: "pending" });
    expect(await db.select().from(schema.wallets)).toEqual([]);
  });
});

describe("redeemReferralOnSubscribe", () => {
  it("credits both wallets once when the friend is past trial and charged", async () => {
    const code = await getOrCreateReferralCode(db, "alice");
    await claimReferralCode(db, "bob", code);
    await seedSubscription("bob", "active");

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
      maxRewardsPerReferrer: REFERRAL_MAX_REWARDS_PER_REFERRER,
    });
  });

  it("does not credit during trial or when payment is past due", async () => {
    const code = await getOrCreateReferralCode(db, "alice");
    await claimReferralCode(db, "bob", code);

    await seedSubscription("bob", "trialing");
    expect(await redeemReferralOnSubscribe(db, "bob")).toBe(false);

    await db
      .update(schema.stripeSubscriptions)
      .set({ status: "past_due", updatedAt: new Date() })
      .where(eq(schema.stripeSubscriptions.userId, "bob"));
    expect(await redeemReferralOnSubscribe(db, "bob")).toBe(false);
    expect(await db.select().from(schema.walletTransactions)).toEqual([]);
  });

  it("caps successful rewards at five per referrer", async () => {
    const code = await getOrCreateReferralCode(db, "alice");

    for (let i = 0; i < REFERRAL_MAX_REWARDS_PER_REFERRER; i++) {
      const friendId = `friend${i}`;
      await seedUser(friendId);
      await claimReferralCode(db, friendId, code);
      await seedSubscription(friendId, "active");
      expect(await redeemReferralOnSubscribe(db, friendId)).toBe(true);
    }

    await seedUser("friend_extra");
    await claimReferralCode(db, "friend_extra", code);
    await seedSubscription("friend_extra", "active");
    expect(await redeemReferralOnSubscribe(db, "friend_extra")).toBe(false);

    const summary = await getReferralSummary(db, "alice");
    expect(summary.rewardedCount).toBe(REFERRAL_MAX_REWARDS_PER_REFERRER);
    expect(summary.pendingCount).toBe(1);
    expect(summary.earnedCents).toBe(REFERRAL_REWARD_CENTS * REFERRAL_MAX_REWARDS_PER_REFERRER);
  });

  it("stops awarding once the global monthly distribution cap would be exceeded", async () => {
    const code = await getOrCreateReferralCode(db, "alice");
    // Leave room for one more success, then refuse the next.
    const almostFull =
      REFERRAL_MONTHLY_DISTRIBUTION_CAP_CENTS - REFERRAL_DISTRIBUTION_PER_SUCCESS_CENTS;
    await db.insert(schema.walletTransactions).values({
      id: crypto.randomUUID(),
      userId: "alice",
      kind: "referral_reward",
      amountCents: almostFull,
      ref: "referral-reward:prior-month-fill",
      createdAt: new Date(),
    });

    await claimReferralCode(db, "bob", code);
    await seedSubscription("bob", "active");
    expect(await redeemReferralOnSubscribe(db, "bob")).toBe(true);

    await claimReferralCode(db, "carol", code);
    await seedSubscription("carol", "active");
    expect(await redeemReferralOnSubscribe(db, "carol")).toBe(false);

    const carolReferral = await db
      .select()
      .from(schema.referrals)
      .where(eq(schema.referrals.refereeUserId, "carol"));
    expect(carolReferral[0]?.status).toBe("pending");
  });
});
