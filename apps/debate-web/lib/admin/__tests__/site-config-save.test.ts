/**
 * @fileoverview Validation for Admin → Config saves, and that every reported
 * field id has a locator the save path can resolve.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { applyCodeChangesToSource } from "@debate-ai/webview/lib/site-config/index";
import { buildSiteConfig } from "../site-config";
import { SITE_CONFIG_LOCATORS, isCodeLocator } from "../site-config-fields";
import { validateSiteConfigChanges } from "../site-config-save";

const repoRoot = path.resolve(import.meta.dirname, "../../../../../");

describe("validateSiteConfigChanges", () => {
  it("rejects unknown ids and empty payloads", () => {
    expect(validateSiteConfigChanges([])).toEqual({ error: "Stage at least one change." });
    expect(validateSiteConfigChanges([{ id: "nope", value: "x" }])).toMatchObject({ error: expect.stringContaining("not an editable") });
  });

  it("rejects blank secret updates", () => {
    expect(validateSiteConfigChanges([{ id: "stripe.webhook_secret", value: "" }])).toMatchObject({
      error: expect.stringContaining("secret"),
    });
  });

  it("accepts known code and env changes", () => {
    const parsed = validateSiteConfigChanges([
      { id: "site.app_name", value: "Acme" },
      { id: "site.next_public_app_url", value: "https://example.com" },
    ]);
    expect(parsed).toEqual({
      changes: [
        { id: "site.app_name", value: "Acme" },
        { id: "site.next_public_app_url", value: "https://example.com" },
      ],
    });
  });
});

describe("SITE_CONFIG_LOCATORS", () => {
  it("covers every id the report exposes", () => {
    for (const item of buildSiteConfig(() => undefined).parts.flatMap((part) => part.groups.flatMap((group) => group.items))) {
      expect(SITE_CONFIG_LOCATORS[item.id], item.id).toBeDefined();
    }
  });

  it("can patch the real site.ts APP_NAME export", () => {
    const locator = SITE_CONFIG_LOCATORS["site.app_name"];
    expect(locator && isCodeLocator(locator)).toBe(true);
    if (!locator || !isCodeLocator(locator)) return;
    const source = readFileSync(path.join(repoRoot, locator.file), "utf8");
    const next = applyCodeChangesToSource(source, [{ locator, value: "Patched Name" }]);
    expect(next).toContain('export const APP_NAME = "Patched Name"');
    expect(next).not.toBe(source);
  });
});
