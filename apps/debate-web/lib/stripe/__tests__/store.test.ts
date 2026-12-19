/**
 * @fileoverview Runs the webhook's persistence against a real in-memory SQLite
 * database built from the actual `0052_stripe_subscriptions.sql` migration,
 * including Stripe's out-of-order delivery (subscription event before the
 * checkout that names the user).
 */
import { createClient } from "@libsql/client"
import { drizzle } from "drizzle-orm/libsql"
import { beforeEach, describe, expect, it } from "vite-plus/test"
import * as schema from "../../database/schema"
import { applySchema } from "../../database/__tests__/schema-sql"
import { PLANS } from "@debate-ai/webview/lib/stripe/plans"
import { getActiveSubscription, saveSubscriptionUpdate } from "../store"
import { subscriptionUpdateForEvent } from "@debate-ai/webview/lib/stripe/webhook"

const TEAM = PLANS.find((p) => p.id === "research-team")!

async function freshDb() {
  const client = createClient({ url: ":memory:" })
  await applySchema(client)
  await client.execute(
    `INSERT INTO user (id, name, email, created_at, updated_at) VALUES ('user_1', 'Coach', 'coach@example.com', 0, 0)`,
  )
  return drizzle(client, { schema })
}

const subscriptionEvent = (status: string) =>
  subscriptionUpdateForEvent({
    id: `evt_${status}`,
    type: status === "canceled" ? "customer.subscription.deleted" : "customer.subscription.updated",
    data: {
      object: {
        id: "sub_1",
        customer: "cus_1",
        status,
        cancel_at_period_end: false,
        items: { data: [{ price: { id: TEAM.priceId }, current_period_end: 1_790_000_000 }] },
      },
    },
  })!

const checkoutEvent = (extra: Record<string, unknown>) =>
  subscriptionUpdateForEvent({
    id: "evt_checkout",
    type: "checkout.session.completed",
    data: { object: { mode: "subscription", subscription: "sub_1", customer: "cus_1", ...extra } },
  })!

describe("stripe subscription store", () => {
  let db: Awaited<ReturnType<typeof freshDb>>
  beforeEach(async () => {
    db = await freshDb()
  })

  it("links a subscription that arrived before its checkout", async () => {
    await saveSubscriptionUpdate(db, subscriptionEvent("active"))
    expect(await getActiveSubscription(db, "user_1")).toBeNull()

    await saveSubscriptionUpdate(db, checkoutEvent({ client_reference_id: "user_1" }))
    const row = await getActiveSubscription(db, "user_1")
    // The checkout's partial update must not wipe the plan/status set earlier.
    expect(row).toMatchObject({ subscriptionId: "sub_1", plan: "research-team", status: "active", customerId: "cus_1" })
    expect(row.currentPeriodEnd).toEqual(new Date(1_790_000_000 * 1000))
  })

  it("attributes a checkout without client_reference_id by email", async () => {
    await saveSubscriptionUpdate(db, checkoutEvent({ customer_details: { email: "Coach@Example.com" } }))
    await saveSubscriptionUpdate(db, subscriptionEvent("trialing"))
    expect(await getActiveSubscription(db, "user_1")).toMatchObject({ status: "trialing" })
  })

  it("stops granting access once the subscription is canceled", async () => {
    await saveSubscriptionUpdate(db, checkoutEvent({ client_reference_id: "user_1" }))
    await saveSubscriptionUpdate(db, subscriptionEvent("active"))
    await saveSubscriptionUpdate(db, subscriptionEvent("canceled"))
    expect(await getActiveSubscription(db, "user_1")).toBeNull()
  })

  it("returns the previously linked account on a later subscription update", async () => {
    await saveSubscriptionUpdate(db, checkoutEvent({ client_reference_id: "user_1" }))
    const linked = await saveSubscriptionUpdate(db, subscriptionEvent("trialing"))
    expect(linked).toBe("user_1")
    const afterCharge = await saveSubscriptionUpdate(db, subscriptionEvent("active"))
    expect(afterCharge).toBe("user_1")
    expect(await getActiveSubscription(db, "user_1")).toMatchObject({ status: "active" })
  })
})
