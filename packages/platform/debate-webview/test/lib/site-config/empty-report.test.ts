import { describe, expect, it } from "vite-plus/test";
import { isEmptyConfigValue, needsFirstRunSetup, reportNeedsSetup } from "../../../src/lib/site-config/empty";
import type { SiteConfigPart } from "../../../src/lib/site-config/types";

const part = (items: SiteConfigPart["groups"][0]["items"]): SiteConfigPart[] => [
  {
    key: "site",
    description: "Site",
    groups: [{ title: "Identity", items }],
  },
];

describe("isEmptyConfigValue extras", () => {
  it("treats todo / tbd / changeme placeholders as empty", () => {
    expect(isEmptyConfigValue({ value: "TODO", editValue: "TODO" })).toBe(true);
    expect(isEmptyConfigValue({ value: "tbd", editValue: "tbd" })).toBe(true);
    expect(isEmptyConfigValue({ value: "ChangeMe", editValue: "ChangeMe" })).toBe(true);
    expect(isEmptyConfigValue({ value: "  Debate AI  ", editValue: "  Debate AI  " })).toBe(false);
  });

  it("prefers editValue over value when both are set", () => {
    expect(isEmptyConfigValue({ value: "ok", editValue: "not set" })).toBe(true);
    expect(isEmptyConfigValue({ value: "", editValue: "ok" })).toBe(false);
  });
});

describe("reportNeedsSetup", () => {
  it("is true when the report already flags needsSetup", () => {
    expect(
      reportNeedsSetup({
        needsSetup: true,
        parts: part([
          {
            id: "site.app_name",
            label: "Site name",
            value: "Debate AI",
            editValue: "Debate AI",
            source: "site.ts",
            origin: "code",
            input: "text",
            required: true,
          },
        ]),
      }),
    ).toBe(true);
  });

  it("falls back to scanning required empty fields", () => {
    expect(
      reportNeedsSetup({
        needsSetup: false,
        parts: part([
          {
            id: "site.app_name",
            label: "Site name",
            value: "",
            editValue: "",
            source: "site.ts",
            origin: "code",
            input: "text",
            required: true,
          },
        ]),
      }),
    ).toBe(true);
    expect(
      reportNeedsSetup({
        needsSetup: false,
        parts: part([
          {
            id: "site.app_name",
            label: "Site name",
            value: "Debate AI",
            editValue: "Debate AI",
            source: "site.ts",
            origin: "code",
            input: "text",
            required: true,
          },
        ]),
      }),
    ).toBe(false);
  });
});

describe("needsFirstRunSetup empty parts", () => {
  it("is false when there are no required items", () => {
    expect(needsFirstRunSetup([])).toBe(false);
    expect(
      needsFirstRunSetup(
        part([
          {
            id: "optional",
            label: "Optional",
            value: "",
            editValue: "",
            source: "x",
            origin: "code",
            input: "text",
          },
        ]),
      ),
    ).toBe(false);
  });
});
