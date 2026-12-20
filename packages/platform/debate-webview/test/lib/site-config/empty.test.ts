import { describe, expect, it } from "vite-plus/test";
import { isEmptyConfigValue, missingRequiredItems, needsFirstRunSetup } from "../../../src/lib/site-config/empty";
import type { SiteConfigPart } from "../../../src/lib/site-config/types";

const part = (items: SiteConfigPart["groups"][0]["items"]): SiteConfigPart[] => [
  {
    key: "site",
    description: "Site",
    groups: [{ title: "Identity", items }],
  },
];

describe("needsFirstRunSetup", () => {
  it("is false when required fields have values", () => {
    expect(
      needsFirstRunSetup(
        part([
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
      ),
    ).toBe(false);
  });

  it("is true when a required field is empty or a placeholder", () => {
    expect(
      needsFirstRunSetup(
        part([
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
      ),
    ).toBe(true);
    expect(isEmptyConfigValue({ value: "not set", editValue: "not set" })).toBe(true);
    expect(isEmptyConfigValue({ value: "CHANGE ME", editValue: "CHANGE ME" })).toBe(true);
  });

  it("treats unset secrets as empty and set secrets as filled", () => {
    expect(isEmptyConfigValue({ value: "not set", editValue: "", secret: true, secretSet: false })).toBe(true);
    expect(isEmptyConfigValue({ value: "set", editValue: "", secret: true, secretSet: true })).toBe(false);
  });

  it("lists only the missing required items", () => {
    const missing = missingRequiredItems(
      part([
        {
          id: "a",
          label: "A",
          value: "",
          editValue: "",
          source: "a",
          origin: "code",
          input: "text",
          required: true,
        },
        {
          id: "b",
          label: "B",
          value: "ok",
          editValue: "ok",
          source: "b",
          origin: "code",
          input: "text",
          required: true,
        },
        {
          id: "c",
          label: "C",
          value: "",
          editValue: "",
          source: "c",
          origin: "code",
          input: "text",
        },
      ]),
    );
    expect(missing.map((item) => item.id)).toEqual(["a"]);
  });
});
