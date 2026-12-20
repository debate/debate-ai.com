import { describe, expect, it } from "vite-plus/test";
import {
  applyCodeLocator,
  groupCodeChangesByFile,
  parseEditValue,
} from "../../../src/lib/site-config/patch/apply";
import { patchTsNumberExport, patchTsStringExport } from "../../../src/lib/site-config/patch/ts-export";
import { patchTsArrayField, patchTsObjectField, patchTsRecordField } from "../../../src/lib/site-config/patch/ts-object";

const SITE = `export const APP_NAME = "Debate AI";
export const GUEST_VIDEO_LIMIT = 10;
`;

const PLANS = `export const PLANS: readonly Plan[] = [
  {
    id: "pro-vip",
    name: "Debate AI Pro VIP",
    amount: 500,
    paymentLink: "https://buy.stripe.com/old",
  },
];
`;

const LIMITS = `export const TIER_LIMITS: Readonly<Record<TierId, TierLimits>> = {
  free: {
    llmRequestsPerDay: 10,
  },
};
`;

const RATE = `export const SUGGESTION_RATE_LIMIT = { perHour: 5, perDay: 20 } as const;
`;

describe("parseEditValue edges", () => {
  it("keeps raw string values (including surrounding spaces)", () => {
    expect(parseEditValue("  hello  ", "string")).toBe("  hello  ");
  });

  it("rejects non-numeric number and nullish-number inputs", () => {
    expect(() => parseEditValue("abc", "number")).toThrow(/Expected a number/);
    expect(() => parseEditValue("abc", "nullish-number")).toThrow(/Expected a number or null/);
    expect(parseEditValue("", "nullish-number")).toBeNull();
  });
});

describe("groupCodeChangesByFile", () => {
  it("groups locators that share a file path", () => {
    const grouped = groupCodeChangesByFile([
      { locator: { type: "ts-string-export", file: "site.ts", name: "APP_NAME" }, value: "A" },
      { locator: { type: "ts-number-export", file: "site.ts", name: "GUEST_VIDEO_LIMIT" }, value: "25" },
      {
        locator: {
          type: "ts-object-field",
          file: "rate.ts",
          exportName: "SUGGESTION_RATE_LIMIT",
          field: "perHour",
          valueKind: "number",
        },
        value: "9",
      },
    ]);
    expect([...grouped.keys()].sort()).toEqual(["rate.ts", "site.ts"]);
    expect(grouped.get("site.ts")).toHaveLength(2);
    expect(grouped.get("rate.ts")).toHaveLength(1);
  });
});

describe("applyCodeLocator branches", () => {
  it("patches number exports and object fields", () => {
    expect(
      applyCodeLocator(SITE, { type: "ts-number-export", file: "site.ts", name: "GUEST_VIDEO_LIMIT" }, "33"),
    ).toContain("GUEST_VIDEO_LIMIT = 33");
    expect(
      applyCodeLocator(
        RATE,
        {
          type: "ts-object-field",
          file: "rate.ts",
          exportName: "SUGGESTION_RATE_LIMIT",
          field: "perDay",
          valueKind: "number",
        },
        "40",
      ),
    ).toContain("perDay: 40");
  });

  it("patches array and record fields through the locator", () => {
    expect(
      applyCodeLocator(
        PLANS,
        {
          type: "ts-array-field",
          file: "plans.ts",
          exportName: "PLANS",
          idKey: "id",
          idValue: "pro-vip",
          field: "amount",
          valueKind: "number",
        },
        "750",
      ),
    ).toContain("amount: 750");
    expect(
      applyCodeLocator(
        LIMITS,
        {
          type: "ts-record-field",
          file: "limits.ts",
          exportName: "TIER_LIMITS",
          recordKey: "free",
          field: "llmRequestsPerDay",
          valueKind: "number",
        },
        "99",
      ),
    ).toMatch(/free:[\s\S]*llmRequestsPerDay: 99/);
  });
});

describe("patch helpers throw on missing targets", () => {
  it("fails when the export, entry, record, or field is missing", () => {
    expect(() => patchTsNumberExport(SITE, "MISSING", 1)).toThrow(/MISSING/);
    expect(() => patchTsStringExport("const x = 1;", "APP_NAME", "x")).toThrow(/APP_NAME/);
    expect(() =>
      patchTsArrayField(PLANS, "PLANS", "id", "missing", "amount", 1, "number"),
    ).toThrow(/id=missing/);
    expect(() =>
      patchTsRecordField(LIMITS, "TIER_LIMITS", "missing", "llmRequestsPerDay", 1, "number"),
    ).toThrow(/TIER_LIMITS\[missing\]/);
    expect(() => patchTsObjectField(RATE, "SUGGESTION_RATE_LIMIT", "missing", 1)).toThrow(/missing/);
    expect(() => patchTsObjectField("const x = {};", "SUGGESTION_RATE_LIMIT", "perHour", 1)).toThrow(
      /SUGGESTION_RATE_LIMIT/,
    );
  });
});
