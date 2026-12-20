import { describe, expect, it } from "vite-plus/test";
import { applyCodeChangesToSource, applyCodeLocator, parseEditValue } from "../../../src/lib/site-config/patch/apply";
import { patchTsNumberExport, patchTsStringExport } from "../../../src/lib/site-config/patch/ts-export";
import { patchTsArrayField, patchTsObjectField, patchTsRecordField } from "../../../src/lib/site-config/patch/ts-object";

const SITE = `export const APP_NAME = "Debate AI";
export const APP_EMAIL = "support@debate-ai.com";
export const APP_ORIGIN = "https://debate-ai.com";
export const GUEST_VIDEO_LIMIT = 10;
`;

const PLANS = `export const PLANS: readonly Plan[] = [
  {
    id: "pro-vip",
    name: "Debate AI Pro VIP",
    amount: 500,
    priceId: "price_old",
    paymentLink: "https://buy.stripe.com/old",
  },
  {
    id: "research-team",
    name: "Debate AI Research Team",
    amount: 4900,
    priceId: "price_team",
    paymentLink: "https://buy.stripe.com/team",
  },
];
`;

const LIMITS = `export const TIER_LIMITS: Readonly<Record<TierId, TierLimits>> = {
  free: {
    llmRequestsPerDay: 10,
    llmMaxTokens: 2048,
    cardSearchesPerDay: 50,
  },
  "pro-vip": {
    llmRequestsPerDay: 200,
    llmMaxTokens: 8192,
    cardSearchesPerDay: null,
  },
};
`;

const RATE = `export const SUGGESTION_RATE_LIMIT = { perHour: 5, perDay: 20 } as const;
`;

describe("ts export patching", () => {
  it("replaces string and number exports", () => {
    expect(patchTsStringExport(SITE, "APP_NAME", "Acme Debate")).toContain('export const APP_NAME = "Acme Debate"');
    expect(patchTsNumberExport(SITE, "GUEST_VIDEO_LIMIT", 25)).toContain("export const GUEST_VIDEO_LIMIT = 25");
  });

  it("throws when the export is missing", () => {
    expect(() => patchTsStringExport(SITE, "MISSING", "x")).toThrow(/MISSING/);
  });
});

describe("ts object patching", () => {
  it("patches a field inside a matching array entry", () => {
    const next = patchTsArrayField(PLANS, "PLANS", "id", "pro-vip", "paymentLink", "https://buy.stripe.com/new", "string");
    expect(next).toContain('paymentLink: "https://buy.stripe.com/new"');
    expect(next).toContain('paymentLink: "https://buy.stripe.com/team"');
    expect(patchTsArrayField(PLANS, "PLANS", "id", "pro-vip", "amount", 999, "number")).toContain("amount: 999");
  });

  it("patches nested record fields including null", () => {
    const unlimited = patchTsRecordField(LIMITS, "TIER_LIMITS", "free", "cardSearchesPerDay", null, "nullish-number");
    expect(unlimited).toMatch(/free:[\s\S]*cardSearchesPerDay: null/);
    const capped = patchTsRecordField(LIMITS, "TIER_LIMITS", "pro-vip", "cardSearchesPerDay", 100, "nullish-number");
    expect(capped).toMatch(/"pro-vip":[\s\S]*cardSearchesPerDay: 100/);
  });

  it("patches a top-level object field", () => {
    expect(patchTsObjectField(RATE, "SUGGESTION_RATE_LIMIT", "perHour", 12)).toContain("perHour: 12");
  });
});

describe("applyCodeLocator", () => {
  it("applies several locators to one file", () => {
    const next = applyCodeChangesToSource(SITE, [
      { locator: { type: "ts-string-export", file: "site.ts", name: "APP_NAME" }, value: "New" },
      { locator: { type: "ts-string-export", file: "site.ts", name: "APP_ORIGIN" }, value: "https://example.com" },
    ]);
    expect(next).toContain('APP_NAME = "New"');
    expect(next).toContain('APP_ORIGIN = "https://example.com"');
  });

  it("parses nullish numbers from editor strings", () => {
    expect(parseEditValue("unlimited", "nullish-number")).toBeNull();
    expect(parseEditValue("null", "nullish-number")).toBeNull();
    expect(parseEditValue("42", "nullish-number")).toBe(42);
    expect(
      applyCodeLocator(LIMITS, {
        type: "ts-record-field",
        file: "limits.ts",
        exportName: "TIER_LIMITS",
        recordKey: "free",
        field: "llmRequestsPerDay",
        valueKind: "nullish-number",
      }, "unlimited"),
    ).toMatch(/free:[\s\S]*llmRequestsPerDay: null/);
  });
});
