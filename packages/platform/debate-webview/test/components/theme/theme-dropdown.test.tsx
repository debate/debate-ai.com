/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { flush, renderHook, type RenderedHook } from "../../helpers/render-hook";

const mocks = vi.hoisted(() => ({
  setTheme: vi.fn(),
  theme: { theme: "light" as string | undefined, resolvedTheme: "light" as string | undefined },
  loadAccountPreferences: vi.fn(),
  saveAccountPreferences: vi.fn(),
  alertPreferenceSaveFailure: vi.fn(),
  resetFontFamilyToTheme: vi.fn(),
}));

vi.mock("next-themes", () => ({
  useTheme: () => ({ ...mocks.theme, setTheme: mocks.setTheme }),
}));

vi.mock("@debate-ai/round", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@debate-ai/round")>()),
  loadAccountPreferences: mocks.loadAccountPreferences,
  saveAccountPreferences: mocks.saveAccountPreferences,
  resetFontFamilyToTheme: mocks.resetFontFamilyToTheme,
  alertPreferenceSaveFailure: mocks.alertPreferenceSaveFailure,
}));

import { formatThemeName, themeColors, themeNames, useThemeState } from "../../../src/components/theme/ThemeDropdown";

let rendered: RenderedHook<ReturnType<typeof useThemeState>, undefined> | null = null;

async function mountHook() {
  rendered = await renderHook(() => useThemeState());
  await flush();
  return rendered;
}

beforeEach(() => {
  localStorage.clear();
  document.cookie = "color-theme=; path=/; max-age=0";
  document.documentElement.className = "";
  mocks.theme.theme = "light";
  mocks.theme.resolvedTheme = "light";
  mocks.loadAccountPreferences.mockResolvedValue(null);
  mocks.saveAccountPreferences.mockResolvedValue({});
  mocks.resetFontFamilyToTheme.mockReturnValue(false);
});

afterEach(async () => {
  await rendered?.unmount();
  rendered = null;
  vi.clearAllMocks();
});

describe("theme registry", () => {
  it("only previews themes the app actually offers, with hex swatches", () => {
    expect(themeNames.length).toBeGreaterThan(5);
    expect(themeNames).toContain("new-york");
    for (const name of themeNames) {
      expect(themeColors[name]).toBeDefined();
      expect(themeColors[name]!.primary).toMatch(/^#[0-9a-f]{6}$/i);
      expect(themeColors[name]!.secondary).toMatch(/^#[0-9a-f]{6}$/i);
    }
    for (const name of Object.keys(themeColors)) {
      expect(themeNames).toContain(name);
    }
  });

  it("formats a kebab-case theme name for display", () => {
    expect(formatThemeName("modern-minimal")).toBe("Modern Minimal");
    expect(formatThemeName("cyberpunk")).toBe("Cyberpunk");
    expect(formatThemeName("doom-64")).toBe("Doom 64");
    expect(formatThemeName("new-york")).toBe("New York");
  });
});

describe("useThemeState", () => {
  it("starts on the default theme class when nothing is saved", async () => {
    const { result } = await mountHook();
    expect(result.current.mounted).toBe(true);
    expect(result.current.colorTheme).toBe("nature");
    expect(document.documentElement.classList.contains("theme-nature")).toBe(true);
  });

  it("restores a saved theme and ignores an unknown one", async () => {
    localStorage.setItem("color-theme", "cyberpunk");
    const first = await mountHook();
    expect(first.result.current.colorTheme).toBe("cyberpunk");
    expect(document.documentElement.classList.contains("theme-cyberpunk")).toBe(true);
    await first.unmount();

    document.documentElement.className = "";
    localStorage.setItem("color-theme", "no-such-theme");
    const second = await mountHook();
    expect(second.result.current.colorTheme).toBe("nature");
  });

  it("adopts the account's theme and mode when they differ from this device", async () => {
    mocks.loadAccountPreferences.mockResolvedValue({ colorTheme: "cyberpunk", themeMode: "dark" });
    const { result } = await mountHook();
    expect(result.current.colorTheme).toBe("cyberpunk");
    expect(localStorage.getItem("color-theme")).toBe("cyberpunk");
    expect(document.cookie).toContain("color-theme=cyberpunk");
    expect(document.documentElement.classList.contains("theme-cyberpunk")).toBe(true);
    expect(mocks.setTheme).toHaveBeenCalledWith("dark");
  });

  it("ignores invalid values from the account and survives a failed load", async () => {
    mocks.loadAccountPreferences.mockResolvedValue({ colorTheme: "bogus", themeMode: "sepia" });
    const { result } = await mountHook();
    expect(result.current.colorTheme).toBe("nature");
    expect(mocks.setTheme).not.toHaveBeenCalled();
    await rendered!.unmount();

    mocks.loadAccountPreferences.mockRejectedValue(new Error("offline"));
    const again = await mountHook();
    expect(again.result.current.colorTheme).toBe("nature");
  });

  it("picks a theme: saves locally, swaps the root class, and works signed out", async () => {
    mocks.saveAccountPreferences.mockResolvedValue(null);
    const { result } = await mountHook();
    await flush(() => result.current.handleThemeChange("bubblegum"));
    expect(result.current.colorTheme).toBe("bubblegum");
    expect(localStorage.getItem("color-theme")).toBe("bubblegum");
    expect(document.documentElement.classList.contains("theme-bubblegum")).toBe(true);
    expect(document.documentElement.classList.contains("theme-nature")).toBe(false);
  });

  it("hands over a theme and mode picked before the account has answered", async () => {
    mocks.loadAccountPreferences.mockReturnValue(new Promise(() => {}));
    const { result } = await mountHook();
    await flush(() => result.current.handleThemeChange("bubblegum"));
    await flush(() => result.current.setMode("dark"));
    expect(mocks.saveAccountPreferences.mock.calls).toEqual([[{ colorTheme: "bubblegum" }], [{ themeMode: "dark" }]]);
  });

  it("doesn't record a custom theme picked signed out as the account's", async () => {
    const { upsertCustomTheme, createDefaultCustomTheme } = await import("@debate-ai/round");
    const custom = upsertCustomTheme(createDefaultCustomTheme("Guest"));
    mocks.saveAccountPreferences.mockResolvedValue(null);
    const { result } = await mountHook();
    await flush(() => result.current.handleThemeChange(custom.id));
    expect(localStorage.getItem("color-theme-account")).toBeNull();
  });

  it("syncs a picked theme to the account when signed in, resetting the font if one was overridden", async () => {
    mocks.loadAccountPreferences.mockResolvedValue({ colorTheme: "modern-minimal", themeMode: "light" });
    const { result } = await mountHook();
    await flush(() => result.current.handleThemeChange("new-york"));
    expect(mocks.saveAccountPreferences).toHaveBeenLastCalledWith({ colorTheme: "new-york" });

    mocks.resetFontFamilyToTheme.mockReturnValue(true);
    await flush(() => result.current.handleThemeChange("twitter"));
    expect(mocks.saveAccountPreferences).toHaveBeenLastCalledWith({ colorTheme: "twitter", fontFamily: "system-default" });
  });

  it("ignores a failed account sync", async () => {
    mocks.loadAccountPreferences.mockResolvedValue({ colorTheme: "modern-minimal", themeMode: "light" });
    mocks.saveAccountPreferences.mockRejectedValue(new Error("500"));
    const { result } = await mountHook();
    await flush(() => result.current.handleThemeChange("new-york"));
    expect(result.current.colorTheme).toBe("new-york");
  });

  it("previews a theme and restores the chosen one when the preview ends", async () => {
    const { result } = await mountHook();
    await flush(() => result.current.handleThemePreview("cyberpunk"));
    expect(document.documentElement.classList.contains("theme-cyberpunk")).toBe(true);
    await flush(() => result.current.handlePreviewEnd());
    expect(document.documentElement.classList.contains("theme-cyberpunk")).toBe(false);
    expect(document.documentElement.classList.contains("theme-nature")).toBe(true);
  });

  it("keeps a committed theme when a stale handler ends the preview afterwards", async () => {
    const { result } = await mountHook();
    const { handleThemePreview, handleThemeChange, handlePreviewEnd } = result.current;
    await flush(() => handleThemePreview("cyberpunk"));
    await flush(() => {
      handleThemeChange("cyberpunk");
      handlePreviewEnd();
    });
    expect(document.documentElement.classList.contains("theme-cyberpunk")).toBe(true);
    expect(localStorage.getItem("color-theme")).toBe("cyberpunk");
  });

  it("does nothing when a preview ends without one started", async () => {
    const { result } = await mountHook();
    const before = document.documentElement.className;
    await flush(() => result.current.handlePreviewEnd());
    expect(document.documentElement.className).toBe(before);
  });

  it("flips light and dark from the resolved theme, falling back through theme to light", async () => {
    const { result } = await mountHook();
    await flush(() => result.current.toggleLightDark());
    expect(mocks.setTheme).toHaveBeenLastCalledWith("dark");

    mocks.theme.resolvedTheme = "dark";
    await rendered!.rerender(undefined);
    await flush(() => rendered!.result.current.toggleLightDark());
    expect(mocks.setTheme).toHaveBeenLastCalledWith("light");
    expect(rendered!.result.current.isDark).toBe(true);

    mocks.theme.resolvedTheme = undefined;
    mocks.theme.theme = undefined;
    await rendered!.rerender(undefined);
    await flush(() => rendered!.result.current.toggleLightDark());
    expect(mocks.setTheme).toHaveBeenLastCalledWith("dark");
    expect(rendered!.result.current.isDark).toBe(false);
  });

  it("sets the mode explicitly and syncs it when signed in", async () => {
    mocks.loadAccountPreferences.mockResolvedValue({ colorTheme: "modern-minimal", themeMode: "light" });
    const { result } = await mountHook();
    await flush(() => result.current.setMode("system"));
    expect(mocks.setTheme).toHaveBeenLastCalledWith("system");
    expect(mocks.saveAccountPreferences).toHaveBeenLastCalledWith({ themeMode: "system" });
  });

  it("applies a custom theme's CSS variables and saves the pick to the account", async () => {
    const { upsertCustomTheme, createDefaultCustomTheme, clearCustomThemeVars } = await import(
      "@debate-ai/round"
    );
    clearCustomThemeVars(document.documentElement);
    const custom = upsertCustomTheme({
      ...createDefaultCustomTheme("Brand"),
      light: {
        ...createDefaultCustomTheme().light,
        primary: "#abcdef",
      },
    });
    mocks.loadAccountPreferences.mockResolvedValue({ colorTheme: "nature", themeMode: "light" });
    const { result } = await mountHook();
    await flush(() => result.current.handleThemeChange(custom.id));
    expect(localStorage.getItem("color-theme")).toBe(custom.id);
    expect(document.documentElement.classList.contains(`theme-${custom.id}`)).toBe(true);
    expect(document.documentElement.style.getPropertyValue("--primary")).toBe("#abcdef");
    expect(mocks.saveAccountPreferences).toHaveBeenLastCalledWith({ colorTheme: custom.id });
    expect(localStorage.getItem("color-theme-account")).toBe(custom.id);
  });

  it("doesn't record a custom pick the account failed to save", async () => {
    const { upsertCustomTheme, createDefaultCustomTheme } = await import("@debate-ai/round");
    const custom = upsertCustomTheme(createDefaultCustomTheme("Unsaved"));
    mocks.loadAccountPreferences.mockResolvedValue({ colorTheme: "nature", themeMode: "light" });
    mocks.saveAccountPreferences.mockRejectedValue(new Error("500"));
    const { result } = await mountHook();
    await flush(() => result.current.handleThemeChange(custom.id));
    expect(localStorage.getItem("color-theme-account")).toBeNull();
  });

  it("reports a theme or mode the account failed to save, and keeps it here", async () => {
    const failure = new Error("503");
    mocks.saveAccountPreferences.mockRejectedValue(failure);
    const { result } = await mountHook();
    await flush(() => result.current.handleThemeChange("bubblegum"));
    await flush(() => result.current.setMode("dark"));
    expect(mocks.alertPreferenceSaveFailure.mock.calls).toEqual([[failure], [failure]]);
    expect(result.current.colorTheme).toBe("bubblegum");
  });

  it("keeps a custom theme the account was never sent instead of adopting a remote preset", async () => {
    const { upsertCustomTheme, createDefaultCustomTheme } = await import("@debate-ai/round");
    const custom = upsertCustomTheme(createDefaultCustomTheme("Keep Me"));
    localStorage.setItem("color-theme", custom.id);
    mocks.loadAccountPreferences.mockResolvedValue({ colorTheme: "cyberpunk", themeMode: "dark" });
    const { result } = await mountHook();
    expect(result.current.colorTheme).toBe(custom.id);
    expect(document.documentElement.classList.contains(`theme-${custom.id}`)).toBe(true);
  });

  it("follows a theme picked on another device after this one's custom theme was saved", async () => {
    const { upsertCustomTheme, createDefaultCustomTheme } = await import("@debate-ai/round");
    const custom = upsertCustomTheme(createDefaultCustomTheme("Old pick"));
    localStorage.setItem("color-theme", custom.id);
    localStorage.setItem("color-theme-account", custom.id);
    mocks.loadAccountPreferences.mockResolvedValue({ colorTheme: "cyberpunk", themeMode: "light" });
    const { result } = await mountHook();
    expect(result.current.colorTheme).toBe("cyberpunk");
    expect(document.documentElement.style.getPropertyValue("--primary")).toBe("");
  });

  it("moves every theme menu on the page from one saved custom theme to another", async () => {
    const { upsertCustomTheme, createDefaultCustomTheme } = await import("@debate-ai/round");
    const old = upsertCustomTheme(createDefaultCustomTheme("Old"));
    const next = upsertCustomTheme(createDefaultCustomTheme("Next"));
    localStorage.setItem("color-theme", old.id);
    localStorage.setItem("color-theme-account", old.id);
    mocks.loadAccountPreferences.mockResolvedValue({ colorTheme: next.id, themeMode: "light" });
    const both = await renderHook(() => [useThemeState(), useThemeState()]);
    await flush();
    expect(both.result.current.map((menu) => menu.colorTheme)).toEqual([next.id, next.id]);
    expect(document.documentElement.classList.contains(`theme-${next.id}`)).toBe(true);
    await both.unmount();
  });

  describe("when the account sync changes the saved custom themes", () => {
    /** What the tool-record merge does: rewrites the store and dispatches `storage` in this window. */
    const adopt = (themes: unknown[]) => {
      const newValue = JSON.stringify(themes);
      localStorage.setItem("custom-themes", newValue);
      window.dispatchEvent(new StorageEvent("storage", { key: "custom-themes", newValue }));
    };

    it("lists a theme made on another device and repaints an edited one", async () => {
      const { createDefaultCustomTheme } = await import("@debate-ai/round");
      const theme = createDefaultCustomTheme("From laptop");
      const { result } = await mountHook();
      expect(result.current.customThemes).toEqual([]);
      await flush(() => adopt([theme]));
      expect(result.current.customThemes).toEqual([theme]);

      await flush(() => result.current.handleThemeChange(theme.id));
      await flush(() => adopt([{ ...theme, light: { ...theme.light, primary: "#fedcba" } }]));
      expect(document.documentElement.style.getPropertyValue("--primary")).toBe("#fedcba");
    });

    it("switches to the account's custom theme once its colours arrive", async () => {
      const { createDefaultCustomTheme } = await import("@debate-ai/round");
      const base = createDefaultCustomTheme("From laptop");
      const theme = { ...base, light: { ...base.light, primary: "#123456" } };
      mocks.loadAccountPreferences.mockResolvedValue({ colorTheme: theme.id, themeMode: "light" });
      const { result } = await mountHook();
      expect(result.current.colorTheme).toBe("nature");

      await flush(() => adopt([theme]));
      expect(result.current.colorTheme).toBe(theme.id);
      expect(localStorage.getItem("color-theme")).toBe(theme.id);
      expect(localStorage.getItem("color-theme-account")).toBe(theme.id);
      expect(document.documentElement.style.getPropertyValue("--primary")).toBe("#123456");
      expect(mocks.saveAccountPreferences).not.toHaveBeenCalled();
    });

    it("keeps a theme picked while waiting, in this menu or another", async () => {
      const { createDefaultCustomTheme } = await import("@debate-ai/round");
      const theme = createDefaultCustomTheme("From laptop");
      mocks.loadAccountPreferences.mockResolvedValue({ colorTheme: theme.id, themeMode: "light" });
      const first = await mountHook();
      await flush(() => first.result.current.handleThemeChange("twitter"));
      await flush(() => adopt([theme]));
      expect(first.result.current.colorTheme).toBe("twitter");
      await first.unmount();

      localStorage.clear();
      await mountHook();
      localStorage.setItem("color-theme", "bubblegum");
      await flush(() => adopt([theme]));
      expect(localStorage.getItem("color-theme")).toBe("bubblegum");
    });

    it("uses the default when the account's own custom theme was deleted", async () => {
      const { upsertCustomTheme, createDefaultCustomTheme } = await import("@debate-ai/round");
      const theme = upsertCustomTheme(createDefaultCustomTheme("Deleted"));
      mocks.loadAccountPreferences.mockResolvedValue({ colorTheme: theme.id, themeMode: "light" });
      const { result } = await mountHook();
      expect(result.current.colorTheme).toBe(theme.id);
      await flush(() => adopt([]));
      expect(result.current.colorTheme).toBe("nature");
      expect(localStorage.getItem("color-theme")).toBe("nature");
    });

    it("falls back to the account's theme when the selected one was deleted elsewhere", async () => {
      const { upsertCustomTheme, createDefaultCustomTheme } = await import("@debate-ai/round");
      const theme = upsertCustomTheme(createDefaultCustomTheme("Deleted"));
      localStorage.setItem("color-theme", theme.id);
      mocks.loadAccountPreferences.mockResolvedValue({ colorTheme: "cyberpunk", themeMode: "light" });
      const { result } = await mountHook();
      expect(result.current.colorTheme).toBe(theme.id);

      await flush(() => adopt([]));
      expect(result.current.colorTheme).toBe("cyberpunk");
      expect(localStorage.getItem("color-theme")).toBe("cyberpunk");
      expect(document.documentElement.classList.contains("theme-cyberpunk")).toBe(true);
      expect(document.documentElement.style.getPropertyValue("--primary")).toBe("");
      expect(mocks.saveAccountPreferences).not.toHaveBeenCalled();
    });
  });

  it("still saves the default to the account when the selected custom theme is deleted here", async () => {
    const { upsertCustomTheme, createDefaultCustomTheme } = await import("@debate-ai/round");
    const theme = upsertCustomTheme(createDefaultCustomTheme("Mine"));
    localStorage.setItem("color-theme", theme.id);
    mocks.loadAccountPreferences.mockResolvedValue({ colorTheme: "cyberpunk", themeMode: "light" });
    const { result } = await mountHook();
    await flush(() => result.current.removeCustomTheme(theme.id));
    expect(result.current.customThemes).toEqual([]);
    expect(result.current.colorTheme).toBe("nature");
    expect(mocks.saveAccountPreferences).toHaveBeenCalledWith({ colorTheme: "nature" });
  });
});
