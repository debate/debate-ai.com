/**
 * @fileoverview The read-only admin Config report: every value names its
 * source, the Stripe links and limits match the constants they are read from,
 * and secrets are reported as set or not set but never returned.
 */
import { describe, expect, it, vi } from "vitest";
import { PLANS } from "@debate-ai/webview/lib/stripe/plans";
import { TIER_LIMITS } from "@debate-ai/webview/lib/stripe/limits";
import { APP_NAME, APP_ORIGIN } from "@debate-ai/webview/lib/config/site";
import { TOP_UPS } from "@debate-ai/file-market";
import { buildSiteConfig, type SiteConfigItem, type SiteConfigPartKey } from "../site-config";

const noEnv = () => undefined;

function items(part: SiteConfigPartKey, readEnv: (key: string) => string | undefined = noEnv): SiteConfigItem[] {
  return buildSiteConfig(readEnv)
    .parts.find((candidate) => candidate.key === part)!
    .groups.flatMap((group) => group.items);
}
const find = (list: SiteConfigItem[], label: string) => list.find((item) => item.label === label)!;

describe("buildSiteConfig", () => {
  it("is read-only and has the four parts in tab order", () => {
    const report = buildSiteConfig(noEnv);
    expect(report.readOnly).toBe(true);
    expect(report.parts.map((part) => part.key)).toEqual(["site", "stripe", "api-limits", "rate-limits"]);
  });

  it("gives every value a source and an origin", () => {
    for (const part of buildSiteConfig(noEnv).parts) {
      for (const item of part.groups.flatMap((group) => group.items)) {
        expect(item.source, item.label).not.toBe("");
        expect(item.value, item.label).not.toBe("");
        expect(item.source.startsWith("environment variable ") ? "env" : "code", item.label).toBe(item.origin);
      }
    }
  });

  it("reads the site name and domain from the site constants", () => {
    const site = items("site");
    expect(find(site, "Site name")).toMatchObject({ value: APP_NAME, origin: "code", source: expect.stringContaining("lib/config/site.ts") });
    expect(find(site, "Domain (canonical origin)").value).toBe(APP_ORIGIN);
  });

  it("shows the base URL override from the environment, or that it is not set", () => {
    expect(find(items("site"), "Base URL override")).toMatchObject({ value: "not set", origin: "env" });
    const env = (key: string) => (key === "NEXT_PUBLIC_APP_URL" ? "https://staging.example.com" : undefined);
    expect(find(items("site", env), "Base URL override").value).toBe("https://staging.example.com");
  });

  it("lists every plan and top-up Payment Link from its constant", () => {
    const stripe = items("stripe");
    for (const plan of PLANS) {
      expect(find(stripe, `${plan.name} · Payment Link`)).toMatchObject({ value: plan.paymentLink, origin: "code" });
      expect(find(stripe, `${plan.name} · price id`).value).toBe(plan.priceId);
    }
    for (const option of TOP_UPS) {
      expect(find(stripe, `${option.label} top-up · Payment Link`).value).toBe(option.paymentLink);
    }
  });

  it("reports Stripe secrets as set or not set without returning them", () => {
    const secret = "whsec_do_not_leak";
    const env = (key: string) => (key === "STRIPE_WEBHOOK_SECRET" ? secret : undefined);
    const stripe = items("stripe", env);
    expect(find(stripe, "Webhook signing secret").value).toBe("set");
    expect(find(stripe, "Stripe API key").value).toBe("not set");
    expect(JSON.stringify(buildSiteConfig(env))).not.toContain(secret);
  });

  it("only asks the environment for names it reports", () => {
    const readEnv = vi.fn((key: string): string | undefined => (key ? undefined : undefined));
    buildSiteConfig(readEnv);
    expect(new Set(readEnv.mock.calls.map(([key]) => key))).toEqual(
      new Set(["NEXT_PUBLIC_APP_URL", "NEXT_PUBLIC_BASE_URL", "NEXT_PUBLIC_DOCS_URL", "STRIPE_WEBHOOK_SECRET", "STRIPE_SECRET_KEY"]),
    );
  });

  it("shows each tier's limits from TIER_LIMITS, with unlimited spelled out", () => {
    const part = buildSiteConfig(noEnv).parts.find((candidate) => candidate.key === "api-limits")!;
    const free = part.groups.find((group) => group.title === "Free")!.items;
    expect(find(free, "AI requests").value).toBe(`${TIER_LIMITS.free.llmRequestsPerDay} / day`);
    const team = part.groups.find((group) => group.title === PLANS.find((plan) => plan.id === "research-team")!.name)!.items;
    expect(TIER_LIMITS["research-team"].cardSearchesPerDay).toBeNull();
    expect(find(team, "Card searches").value).toBe("Unlimited");
    expect(find(team, "Card searches").source).toContain("TIER_LIMITS[research-team].cardSearchesPerDay");
  });

  it("describes the rate limits with their cooldowns", () => {
    const rates = items("rate-limits");
    expect(find(rates, "Feedback").value).toBe("1 message per 1 hour");
    expect(find(rates, "Reference text suggestions").value).toMatch(/^\d+ per hour, \d+ per day$/);
    expect(find(rates, "Retry-After on a busy database").value).toMatch(/seconds$/);
  });
});
