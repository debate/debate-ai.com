/** @vitest-environment jsdom */
/**
 * @fileoverview Settings → Debate Account subscription block: plan cards with
 * AI request limits, today's usage meter, and the upgrade CTA.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"

import { bodyText, cleanup, mount } from "../../helpers/dom"

const openSubscription = vi.hoisted(() => vi.fn())

vi.mock("../../../src/lib/stripe/subscription-dialog", () => ({
  openSubscriptionDialog: openSubscription,
}))
vi.mock("../../../src/components/pricing/UsageMeter", () => ({
  UsageMeter: () => <div data-testid="usage-meter" />,
}))

beforeEach(() => {
  openSubscription.mockClear()
})
afterEach(() => {
  cleanup()
})

describe("SubscriptionSection", () => {
  it("lists Free, Pro VIP, and Research Team with AI request limits and prices", async () => {
    const { SubscriptionSection } = await import("../../../src/components/settings/sections/SubscriptionSection")
    mount(<SubscriptionSection />)
    const text = bodyText()
    expect(text).toContain("Plans & AI request limits")
    expect(text).toContain("Free")
    expect(text).toContain("$0")
    expect(text).toContain("10 AI requests / day")
    expect(text).toContain("Pro VIP")
    expect(text).toContain("$5")
    expect(text).toContain("200 AI requests / day")
    expect(text).toContain("Research Team")
    expect(text).toContain("$49")
    expect(text).toContain("1,000 AI requests / day")
    expect(text).toContain("Unlimited card searches")
    expect(text).toContain("Team roster of up to 10 students")
    expect(text).toContain("Team management for students and permissions")
    expect(text).toContain("More practice drills — up to 200 assigned to your students")
    expect(text).not.toMatch(/tokens per AI response/i)
    expect(text).toContain("Today's AI requests")
    expect(text).toContain("midnight UTC")
  })

  it("opens the subscription dialog from Upgrade subscription", async () => {
    const { SubscriptionSection } = await import("../../../src/components/settings/sections/SubscriptionSection")
    const { container } = mount(<SubscriptionSection />)
    const upgrade = [...container.querySelectorAll("button")].find((b) => b.textContent === "Upgrade subscription")!
    upgrade.click()
    expect(openSubscription).toHaveBeenCalledTimes(1)
    expect(container.querySelector('[data-testid="usage-meter"]')).not.toBeNull()
    expect(container.querySelector("#settings-upgrade")).not.toBeNull()
    expect(container.querySelector("#settings-ai-requests")).not.toBeNull()
  })
})
