/**
 * @vitest-environment jsdom
 */
import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";
import {
  CUSTOM_THEME_CSS_VARS,
  CUSTOM_THEMES_STORAGE_KEY,
  applyCustomThemeVars,
  clearCustomThemeVars,
  createCustomThemeId,
  createDefaultCustomTheme,
  customThemeBootstrapScript,
  deleteCustomTheme,
  expandPaletteToCssVars,
  getCustomTheme,
  isCustomColorThemeId,
  isHexColor,
  readCustomThemes,
  resolveThemeMode,
  slugifyThemeName,
  upgradeCustomThemesForSync,
  upsertCustomTheme,
  writeCustomThemes,
} from "../src/state/customThemes";

beforeEach(() => {
  localStorage.clear();
  document.documentElement.className = "";
  clearCustomThemeVars(document.documentElement);
});

afterEach(() => {
  localStorage.clear();
  document.documentElement.className = "";
  clearCustomThemeVars(document.documentElement);
});

describe("isCustomColorThemeId", () => {
  it("accepts custom-prefixed kebab ids", () => {
    expect(isCustomColorThemeId("custom-my-theme")).toBe(true);
    expect(isCustomColorThemeId("custom-theme-2")).toBe(true);
  });

  it("rejects presets and malformed ids", () => {
    expect(isCustomColorThemeId("nature")).toBe(false);
    expect(isCustomColorThemeId("Custom-Theme")).toBe(false);
    expect(isCustomColorThemeId("custom_theme")).toBe(false);
    expect(isCustomColorThemeId(null)).toBe(false);
  });
});

describe("slugifyThemeName / createCustomThemeId", () => {
  it("slugifies display names", () => {
    expect(slugifyThemeName("My Cool Theme!")).toBe("my-cool-theme");
  });

  it("gives two themes of the same name different ids, as two devices would", () => {
    const first = createCustomThemeId("Ocean");
    expect(first).toMatch(/^custom-ocean-[0-9a-f]{10}$/);
    expect(isCustomColorThemeId(first)).toBe(true);
    expect(createCustomThemeId("Ocean")).not.toBe(first);
    expect(createCustomThemeId("!!!")).toMatch(/^custom-theme-[0-9a-f]{10}$/);
  });
});

describe("isHexColor", () => {
  it("accepts 3- and 6-digit hex", () => {
    expect(isHexColor("#abc")).toBe(true);
    expect(isHexColor("#a1b2c3")).toBe(true);
    expect(isHexColor("red")).toBe(false);
    expect(isHexColor("#gg0000")).toBe(false);
  });
});

describe("read/write/upsert/delete", () => {
  it("round-trips a custom theme through localStorage", () => {
    const theme = createDefaultCustomTheme("Forest");
    theme.light.primary = "#123456";
    const saved = upsertCustomTheme(theme);
    expect(saved.name).toBe("Forest");
    expect(readCustomThemes()).toHaveLength(1);
    expect(getCustomTheme(saved.id)?.light.primary).toBe("#123456");
    expect(localStorage.getItem(CUSTOM_THEMES_STORAGE_KEY)).toContain("Forest");
  });

  it("rejects empty names and drops corrupt storage entries", () => {
    writeCustomThemes([
      // @ts-expect-error intentional corrupt payload
      { id: "custom-bad", name: "  ", light: {}, dark: {} },
      createDefaultCustomTheme("Ok"),
    ]);
    expect(readCustomThemes().map((t) => t.name)).toEqual(["Ok"]);
  });

  it("updates in place and deletes by id", () => {
    const theme = upsertCustomTheme(createDefaultCustomTheme("One"));
    upsertCustomTheme({ ...theme, name: "Two" });
    expect(getCustomTheme(theme.id)?.name).toBe("Two");
    deleteCustomTheme(theme.id);
    expect(getCustomTheme(theme.id)).toBeNull();
    expect(readCustomThemes()).toEqual([]);
  });
});

describe("upgradeCustomThemesForSync", () => {
  /** A theme as stored before themes synced: an id from its name, and no `syncId`. */
  const legacy = (id: string, name: string, primary = "#111111") => {
    const { syncId: _none, ...theme } = createDefaultCustomTheme(name);
    return { ...theme, id, light: { ...theme.light, primary } };
  };

  it("gives a legacy theme a unique id and keeps it selected", () => {
    localStorage.setItem(CUSTOM_THEMES_STORAGE_KEY, JSON.stringify([legacy("custom-my-theme", "My theme", "#abcdef")]));
    localStorage.setItem("color-theme", "custom-my-theme");
    const seen: Array<string | null> = [];
    const onChange = () => seen.push(localStorage.getItem("color-theme"));
    window.addEventListener("custom-themes-changed", onChange);

    upgradeCustomThemesForSync();
    window.removeEventListener("custom-themes-changed", onChange);

    const [theme] = readCustomThemes();
    expect(theme!.id).toMatch(/^custom-my-theme-[0-9a-f]{10}$/);
    expect(theme!.syncId).toBe(theme!.id);
    expect(theme!.light.primary).toBe("#abcdef");
    expect(localStorage.getItem("color-theme")).toBe(theme!.id);
    expect(document.cookie).toContain(`color-theme=${theme!.id}`);
    // The listener already sees the renamed selection.
    expect(seen).toEqual([theme!.id]);
  });

  it("leaves an upgraded theme and an unrelated selection alone", () => {
    const synced = upsertCustomTheme(createDefaultCustomTheme("Synced"));
    writeCustomThemes([synced, legacy("custom-old", "Old")]);
    localStorage.setItem("color-theme", "nature");
    upgradeCustomThemesForSync();
    const once = readCustomThemes();
    expect(once[0]).toEqual(synced);
    expect(once[1]!.syncId).toBe(once[1]!.id);
    expect(localStorage.getItem("color-theme")).toBe("nature");

    upgradeCustomThemesForSync();
    expect(readCustomThemes()).toEqual(once);
  });

  it("ignores a syncId that isn't the theme's own id", () => {
    localStorage.setItem(CUSTOM_THEMES_STORAGE_KEY, JSON.stringify([{ ...legacy("custom-a", "A"), syncId: "custom-b" }]));
    expect(readCustomThemes()[0]!.syncId).toBeUndefined();
  });
});

describe("expandPaletteToCssVars / apply / clear", () => {
  it("fills derived tokens from the editable palette", () => {
    const theme = createDefaultCustomTheme("Test");
    const vars = expandPaletteToCssVars(theme.light);
    expect(vars["--primary"]).toBe(theme.light.primary);
    expect(vars["--popover"]).toBe(theme.light.card);
    expect(vars["--sidebar-primary"]).toBe(theme.light.primary);
    expect(vars["--chart-2"]).toBe(theme.light.accent);
    expect(Object.keys(vars).sort()).toEqual([...CUSTOM_THEME_CSS_VARS].sort());
  });

  it("writes and clears inline CSS variables on the root", () => {
    const theme = createDefaultCustomTheme("Paint");
    theme.light.primary = "#112233";
    applyCustomThemeVars(theme, "light", document.documentElement);
    expect(document.documentElement.style.getPropertyValue("--primary")).toBe("#112233");
    clearCustomThemeVars(document.documentElement);
    expect(document.documentElement.style.getPropertyValue("--primary")).toBe("");
  });

  it("applies the dark palette when mode is dark", () => {
    const theme = createDefaultCustomTheme("Night");
    theme.dark.background = "#010203";
    applyCustomThemeVars(theme, "dark", document.documentElement);
    expect(document.documentElement.style.getPropertyValue("--background")).toBe("#010203");
  });
});

describe("resolveThemeMode", () => {
  it("reads the dark class, then localStorage theme", () => {
    document.documentElement.classList.add("dark");
    expect(resolveThemeMode()).toBe("dark");
    document.documentElement.classList.remove("dark");
    localStorage.setItem("theme", "light");
    expect(resolveThemeMode()).toBe("light");
  });
});

describe("customThemeBootstrapScript", () => {
  it("returns an IIFE that references the storage key", () => {
    const script = customThemeBootstrapScript();
    expect(script.startsWith("(function(){")).toBe(true);
    expect(script).toContain(CUSTOM_THEMES_STORAGE_KEY);
    expect(script).toContain("color-theme");
  });
});
