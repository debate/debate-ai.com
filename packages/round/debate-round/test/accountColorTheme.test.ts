/**
 * @vitest-environment jsdom
 */
import { beforeEach, describe, expect, it } from "vite-plus/test";
import {
  ACCOUNT_CUSTOM_THEME_KEY,
  chooseAccountColorTheme,
  markColorThemeOnAccount,
  usableColorTheme,
} from "../src/state/accountColorTheme";
import { createDefaultCustomTheme, upsertCustomTheme } from "../src/state/customThemes";

const KEEP = { colorTheme: null, waitingFor: null };

beforeEach(() => localStorage.clear());

describe("usableColorTheme", () => {
  it("accepts presets, aliases and custom themes held here", () => {
    const mine = upsertCustomTheme(createDefaultCustomTheme("Mine"));
    expect(usableColorTheme("cyberpunk")).toBe("cyberpunk");
    expect(usableColorTheme("debate-ai")).toBe("new-york");
    expect(usableColorTheme(mine.id)).toBe(mine.id);
    expect(usableColorTheme("custom-elsewhere")).toBeNull();
    expect(usableColorTheme("bogus")).toBeNull();
    expect(usableColorTheme(null)).toBeNull();
  });
});

describe("chooseAccountColorTheme", () => {
  it("takes the account's preset or custom theme over a preset here", () => {
    const theme = upsertCustomTheme(createDefaultCustomTheme("Synced"));
    expect(chooseAccountColorTheme("cyberpunk", "nature")).toEqual({ colorTheme: "cyberpunk", waitingFor: null });
    expect(chooseAccountColorTheme(theme.id, "nature")).toEqual({ colorTheme: theme.id, waitingFor: null });
  });

  it("waits for a custom theme whose colours aren't here", () => {
    expect(chooseAccountColorTheme("custom-elsewhere", "nature")).toEqual({
      colorTheme: null,
      waitingFor: "custom-elsewhere",
    });
  });

  it("keeps a custom theme the account never had, and replaces one it did", () => {
    const theme = upsertCustomTheme(createDefaultCustomTheme("Local"));
    expect(chooseAccountColorTheme("cyberpunk", theme.id)).toEqual(KEEP);
    expect(chooseAccountColorTheme("custom-elsewhere", theme.id)).toEqual(KEEP);
    markColorThemeOnAccount(theme.id);
    expect(chooseAccountColorTheme("cyberpunk", theme.id)).toEqual({ colorTheme: "cyberpunk", waitingFor: null });
  });

  it("keeps the theme here when the account's is missing or unknown", () => {
    expect(chooseAccountColorTheme(null, "nature")).toEqual(KEEP);
    expect(chooseAccountColorTheme("bogus", "nature")).toEqual(KEEP);
  });
});

describe("markColorThemeOnAccount", () => {
  it("records custom themes only", () => {
    markColorThemeOnAccount("cyberpunk");
    expect(localStorage.getItem(ACCOUNT_CUSTOM_THEME_KEY)).toBeNull();
    markColorThemeOnAccount("custom-mine");
    expect(localStorage.getItem(ACCOUNT_CUSTOM_THEME_KEY)).toBe("custom-mine");
  });
});
