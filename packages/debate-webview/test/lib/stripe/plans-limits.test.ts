/**
 * @fileoverview Plan lookup and tier limits: price ids map to plans, checkout
 * links carry only Stripe-safe account tags, and a paying subscriber on an
 * unrecognised plan is never dropped to free.
 */

import { describe, expect, it } from "vitest";
import { describeLimits, DAILY_LIMIT_KEY, limitsFor, TIER_LIMITS, tierForPlan } from "../../../src/lib/stripe/limits";
import { ACTIVE_STATUSES, checkoutUrl, PLANS, planForPrice } from "../../../src/lib/stripe/plans";

describe("planForPrice", () => {
  it("maps each plan's price id back to the plan", () => {
    for (const plan of PLANS) expect(planForPrice(plan.priceId)).toBe(plan.id);
  });

  it("answers unknown for a missing or unrecognised price", () => {
    expect(planForPrice("price_nope")).toBe("unknown");
    expect(planForPrice(null)).toBe("unknown");
    expect(planForPrice(undefined)).toBe("unknown");
  });
});

describe("checkoutUrl", () => {
  const plan = PLANS[0];

  it("is the bare payment link without an account", () => {
    expect(checkoutUrl(plan)).toBe(new URL(plan.paymentLink).toString());
  });

  it("tags the purchase with the user id and prefills the email", () => {
    const url = new URL(checkoutUrl(plan, { userId: "user_123-ab", email: "a+b@example.com" }));
    expect(url.searchParams.get("client_reference_id")).toBe("user_123-ab");
    expect(url.searchParams.get("prefilled_email")).toBe("a+b@example.com");
  });

  it("leaves out a user id Stripe would reject but still prefills the email", () => {
    for (const userId of ["has space", "semi;colon", "x".repeat(201), ""]) {
      const url = new URL(checkoutUrl(plan, { userId, email: "a@example.com" }));
      expect(url.searchParams.has("client_reference_id")).toBe(false);
      expect(url.searchParams.get("prefilled_email")).toBe("a@example.com");
    }
  });

  it("accepts a user id at the 200 character limit", () => {
    const userId = "x".repeat(200);
    expect(new URL(checkoutUrl(plan, { userId })).searchParams.get("client_reference_id")).toBe(userId);
  });

  it("ignores null account fields", () => {
    expect(checkoutUrl(plan, { userId: null, email: null })).toBe(checkoutUrl(plan));
  });
});

describe("ACTIVE_STATUSES", () => {
  it("keeps features on for trialing and past-due subscriptions, not cancelled ones", () => {
    expect(ACTIVE_STATUSES.has("active")).toBe(true);
    expect(ACTIVE_STATUSES.has("trialing")).toBe(true);
    expect(ACTIVE_STATUSES.has("past_due")).toBe(true);
    expect(ACTIVE_STATUSES.has("canceled")).toBe(false);
  });
});

describe("tierForPlan", () => {
  it("is free without a plan", () => {
    expect(tierForPlan(null)).toBe("free");
    expect(tierForPlan(undefined)).toBe("free");
    expect(tierForPlan("")).toBe("free");
  });

  it("returns a known plan as its own tier", () => {
    expect(tierForPlan("pro-vip")).toBe("pro-vip");
    expect(tierForPlan("research-team")).toBe("research-team");
  });

  it("gives an unrecognised paid plan Pro rather than free", () => {
    expect(tierForPlan("unknown")).toBe("pro-vip");
    expect(tierForPlan("legacy-gold")).toBe("pro-vip");
  });
});

describe("limitsFor and DAILY_LIMIT_KEY", () => {
  it("returns the table entry for each tier", () => {
    for (const tier of Object.keys(TIER_LIMITS) as (keyof typeof TIER_LIMITS)[]) {
      expect(limitsFor(tier)).toBe(TIER_LIMITS[tier]);
    }
  });

  it("points every daily metric at a numeric-or-null limit on every tier", () => {
    for (const limits of Object.values(TIER_LIMITS)) {
      for (const key of Object.values(DAILY_LIMIT_KEY)) {
        const value = limits[key];
        expect(value === null || typeof value === "number").toBe(true);
      }
    }
  });

  it("never gives a paid tier a lower daily AI limit than free", () => {
    for (const plan of PLANS) {
      expect(limitsFor(plan.id).llmRequestsPerDay as number).toBeGreaterThan(limitsFor("free").llmRequestsPerDay as number);
    }
  });
});

describe("describeLimits", () => {
  it("lists the five usage lines, with thousands separators, and no team lines for free", () => {
    expect(describeLimits(limitsFor("pro-vip"))).toEqual([
      "200 AI requests / day",
      "Up to 8,192 tokens per AI response",
      "300 card AI analyses / day",
      "1,000 card searches / day",
      "200 results per card search",
    ]);
  });

  it("says Unlimited for a null daily limit and appends the team lines for a coach tier", () => {
    expect(describeLimits(limitsFor("research-team"))).toEqual([
      "1,000 AI requests / day",
      "Up to 16,384 tokens per AI response",
      "1,500 card AI analyses / day",
      "Unlimited card searches",
      "200 results per card search",
      "Team roster of up to 10 students",
      "Team management for students and permissions",
      "100 lesson plans assigned to your students",
      "More practice drills — up to 200 assigned to your students",
    ]);
  });
});
