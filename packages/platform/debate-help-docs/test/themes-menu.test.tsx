/** @vitest-environment jsdom */
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ThemeProvider } from "next-themes";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  loadAccountPreferences: vi.fn(),
  saveAccountPreferences: vi.fn(),
  resetFontFamilyToTheme: vi.fn(),
  alertPreferenceSaveFailure: vi.fn(),
}));

// Lean mock: the `@debate-ai/round` barrel pulls editor/rankings graphs that
// need assembled submodules. Theme + font settings are enough for this menu.
vi.mock("@debate-ai/round", async () => {
  const theme = await import("../../../round/debate-round/src/state/themeSettings");
  const font = await import("../../../round/debate-round/src/state/fontSettings");
  const custom = await import("../../../round/debate-round/src/state/customThemes");
  const account = await import("../../../round/debate-round/src/state/accountColorTheme");
  return {
    ...account,
    ...theme,
    ...font,
    ...custom,
    loadAccountPreferences: mocks.loadAccountPreferences,
    saveAccountPreferences: mocks.saveAccountPreferences,
    resetFontFamilyToTheme: mocks.resetFontFamilyToTheme,
    alertPreferenceSaveFailure: mocks.alertPreferenceSaveFailure,
  };
});

import { APP_FONT_VAR, THEME_NAMES } from "@debate-ai/round";
import { themeNames } from "@debate-ai/webview/components/theme/ThemeDropdown";
import { ThemesMenu, readActiveColorTheme, THEME_MODE_OPTIONS } from "../components/fumadocs/layout/themes-menu";
import { TooltipProvider } from "../components/ui/tooltip";

let root: Root | null = null;
let container: HTMLElement | null = null;

beforeAll(() => {
  // jsdom lacks what Radix's popper and next-themes lean on.
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    dispatchEvent: () => false,
    onchange: null,
  })) as unknown as typeof window.matchMedia;
  Element.prototype.scrollIntoView ??= () => {};
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.releasePointerCapture ??= () => {};
});

beforeEach(() => {
  localStorage.clear();
  document.cookie = "color-theme=; path=/; max-age=0";
  document.documentElement.className = "";
  mocks.loadAccountPreferences.mockResolvedValue(null);
  mocks.saveAccountPreferences.mockResolvedValue({});
  mocks.resetFontFamilyToTheme.mockReturnValue(false);
});

afterEach(async () => {
  await act(async () => root?.unmount());
  container?.remove();
  root = null;
  container = null;
  document.body.innerHTML = "";
  vi.clearAllMocks();
});

async function mount(ui: ReactNode) {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root!.render(
      <ThemeProvider attribute="class" defaultTheme="light" enableSystem disableTransitionOnChange>
        <TooltipProvider>{ui}</TooltipProvider>
      </ThemeProvider>,
    ),
  );
}

const trigger = () => document.querySelector<HTMLButtonElement>("[data-themes-trigger]")!;
const menu = () => document.querySelector<HTMLElement>("[data-themes-menu]");

async function openWithKeyboard() {
  await act(async () => {
    trigger().focus();
    trigger().dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  });
}

describe("ThemesMenu trigger", () => {
  it("is a labelled Appearance button with the swatch-book icon, in both looks", async () => {
    await mount(
      <>
        <ThemesMenu variant="toolbar" />
        <ThemesMenu variant="icon" />
      </>,
    );
    const triggers = [...document.querySelectorAll<HTMLButtonElement>("[data-themes-trigger]")];
    expect(triggers).toHaveLength(2);
    for (const button of triggers) {
      expect(button.getAttribute("aria-label")).toBe("Appearance");
      expect(button.getAttribute("aria-haspopup")).toBe("menu");
      expect(button.querySelector("svg")?.classList.contains("lucide-swatch-book")).toBe(true);
    }
    expect(triggers[0]!.textContent).toBe("Appearance");
    expect(triggers[1]!.getAttribute("title")).toBe("Appearance");
  });
});

describe("ThemesMenu items", () => {
  it("offers Zoom, Light/Dark/System, colour themes, then fonts", async () => {
    await mount(<ThemesMenu />);
    await openWithKeyboard();
    expect(menu()).not.toBeNull();

    const zoom = [...document.querySelectorAll("[data-zoom-action]")].map((el) => el.getAttribute("data-zoom-action"));
    expect(zoom).toEqual(["in", "out", "reset"]);

    const modes = [...document.querySelectorAll("[data-theme-mode]")].map((el) => el.getAttribute("data-theme-mode"));
    expect(modes).toEqual(["light", "dark", "system"]);
    expect(THEME_MODE_OPTIONS.map((option) => option.value)).toEqual(modes);

    const colors = [...document.querySelectorAll("[data-color-theme]")].map((el) => el.getAttribute("data-color-theme"));
    expect(colors).toEqual([...THEME_NAMES]);
    expect(colors).toEqual([...themeNames]);
    expect(colors.length).toBeGreaterThan(20);
    expect(document.querySelector("[data-create-custom-theme]")).not.toBeNull();
    expect(menu()!.textContent).toContain("Custom theme…");

    const fonts = [...document.querySelectorAll("[data-font-family]")].map((el) => el.getAttribute("data-font-family"));
    expect(fonts[0]).toBe("system-default");
    expect(fonts.length).toBeGreaterThan(10);

    // Order: zoom, theme mode, colour themes, fonts.
    const zoomEl = document.querySelector("[data-zoom-action]")!;
    const modeEl = document.querySelector("[data-theme-mode]")!;
    const colorEl = document.querySelector("[data-color-theme]")!;
    const fontEl = document.querySelector("[data-font-family]")!;
    expect(zoomEl.compareDocumentPosition(modeEl) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(modeEl.compareDocumentPosition(colorEl) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(colorEl.compareDocumentPosition(fontEl) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("marks the current mode, colour theme, and font", async () => {
    localStorage.setItem("color-theme", "cyberpunk");
    localStorage.setItem("fontFamily", "Inter");
    document.documentElement.classList.add("theme-cyberpunk");
    await mount(<ThemesMenu />);
    await openWithKeyboard();

    const checked = [...document.querySelectorAll('[role="menuitemradio"][aria-checked="true"]')];
    expect(
      checked.map(
        (el) =>
          el.getAttribute("data-theme-mode") ??
          el.getAttribute("data-color-theme") ??
          el.getAttribute("data-font-family"),
      ),
    ).toEqual(["light", "cyberpunk", "Inter"]);
  });

  it("is reachable and operable from the keyboard", async () => {
    await mount(<ThemesMenu />);
    await openWithKeyboard();
    const content = menu()!;
    expect(content.getAttribute("role")).toBe("menu");
    expect(content.getAttribute("aria-label")).toBe("Appearance");
    await act(async () => {
      content.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(menu()).toBeNull();
  });
});

describe("ThemesMenu zoom and font", () => {
  it("zooms in from the menu without closing it", async () => {
    await mount(<ThemesMenu />);
    await openWithKeyboard();
    await act(async () => {
      document.querySelector<HTMLElement>('[data-zoom-action="in"]')!.click();
    });
    expect(localStorage.getItem("debate-docs-zoom")).toBe("110");
    expect(document.documentElement.style.getPropertyValue("--debate-docs-zoom")).toBe("1.1");
    expect(menu()).not.toBeNull();
    expect(menu()!.textContent).toContain("Zoom · 110%");
  });

  it("stores a font where the app does and syncs a signed-in account", async () => {
    mocks.loadAccountPreferences.mockResolvedValue({ colorTheme: "modern-minimal", themeMode: "light" });
    await mount(<ThemesMenu />);
    await openWithKeyboard();
    await act(async () => {
      document.querySelector<HTMLElement>('[data-font-family="Inter"]')!.click();
    });
    expect(localStorage.getItem("fontFamily")).toBe("Inter");
    expect(mocks.saveAccountPreferences).toHaveBeenCalledWith({ fontFamily: "Inter" });
    expect(menu()).not.toBeNull();
    expect(mocks.alertPreferenceSaveFailure).not.toHaveBeenCalled();
  });

  it("reports a font the account failed to save, and keeps it here", async () => {
    const failure = new Error("503");
    mocks.saveAccountPreferences.mockRejectedValue(failure);
    await mount(<ThemesMenu />);
    await openWithKeyboard();
    await act(async () => {
      document.querySelector<HTMLElement>('[data-font-family="Inter"]')!.click();
    });
    expect(mocks.alertPreferenceSaveFailure).toHaveBeenCalledWith(failure);
    expect(localStorage.getItem("fontFamily")).toBe("Inter");
  });
});

describe("ThemesMenu persistence", () => {
  it("stores a colour theme where the app does: localStorage, cookie, <html> class", async () => {
    await mount(<ThemesMenu />);
    await openWithKeyboard();
    await act(async () => {
      document.querySelector<HTMLElement>('[data-color-theme="kodama-grove"]')!.click();
    });
    expect(localStorage.getItem("color-theme")).toBe("kodama-grove");
    expect(document.cookie).toContain("color-theme=kodama-grove");
    expect(document.documentElement.classList.contains("theme-kodama-grove")).toBe(true);
    expect(readActiveColorTheme(document.documentElement)).toBe("kodama-grove");
    expect(menu()).toBeNull();

    await openWithKeyboard();
    const checked = document.querySelector('[data-color-theme][aria-checked="true"]');
    expect(checked?.getAttribute("data-color-theme")).toBe("kodama-grove");
  });

  it("switches colour themes without leaving the previous theme class behind", async () => {
    await mount(<ThemesMenu />);
    await openWithKeyboard();
    await act(async () => {
      document.querySelector<HTMLElement>('[data-color-theme="twitter"]')!.click();
    });
    await openWithKeyboard();
    await act(async () => {
      document.querySelector<HTMLElement>('[data-color-theme="graphite"]')!.click();
    });
    const themeClasses = [...document.documentElement.classList].filter((name) => name.startsWith("theme-"));
    expect(themeClasses).toEqual(["theme-graphite"]);
  });

  it("stores the mode under next-themes' key and applies the dark class, keeping the menu open", async () => {
    await mount(<ThemesMenu />);
    await openWithKeyboard();
    await act(async () => {
      document.querySelector<HTMLElement>('[data-theme-mode="dark"]')!.click();
    });
    expect(localStorage.getItem("theme")).toBe("dark");
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(menu()).not.toBeNull();
    expect(document.querySelector('[data-theme-mode][aria-checked="true"]')?.getAttribute("data-theme-mode")).toBe("dark");

    await act(async () => {
      document.querySelector<HTMLElement>('[data-theme-mode="system"]')!.click();
    });
    expect(localStorage.getItem("theme")).toBe("system");
  });

  it("syncs a signed-in account's choice, like the app's own menu", async () => {
    mocks.loadAccountPreferences.mockResolvedValue({ colorTheme: "modern-minimal", themeMode: "light" });
    await mount(<ThemesMenu />);
    await openWithKeyboard();
    await act(async () => {
      document.querySelector<HTMLElement>('[data-color-theme="supabase"]')!.click();
    });
    expect(mocks.saveAccountPreferences).toHaveBeenCalledWith({ colorTheme: "supabase" });
  });
});

describe("ThemesMenu hover preview", () => {
  const item = (name: string) => document.querySelector<HTMLElement>(`[data-color-theme="${name}"]`)!;
  const themeClasses = () => [...document.documentElement.classList].filter((name) => name.startsWith("theme-"));
  const hover = (el: HTMLElement) => act(async () => void el.dispatchEvent(new MouseEvent("pointerover", { bubbles: true })));
  const unhover = (el: HTMLElement) => act(async () => void el.dispatchEvent(new MouseEvent("pointerout", { bubbles: true, relatedTarget: document.body })));

  async function mountWithTheme(name: string) {
    localStorage.setItem("color-theme", name);
    document.documentElement.classList.add(`theme-${name}`);
    await mount(<ThemesMenu />);
    await openWithKeyboard();
  }

  it("applies a theme on hover without committing it", async () => {
    await mountWithTheme("twitter");
    await hover(item("cyberpunk"));
    expect(themeClasses()).toEqual(["theme-cyberpunk"]);
    expect(localStorage.getItem("color-theme")).toBe("twitter");
    expect(document.cookie).not.toContain("color-theme=cyberpunk");
    expect(mocks.saveAccountPreferences).not.toHaveBeenCalled();
  });

  it("keeps the checkmark on the current theme while previewing", async () => {
    await mountWithTheme("twitter");
    await hover(item("cyberpunk"));
    expect(document.querySelector('[data-color-theme][aria-checked="true"]')?.getAttribute("data-color-theme")).toBe("twitter");
  });

  it("follows the pointer from item to item and reverts when it leaves", async () => {
    await mountWithTheme("twitter");
    await hover(item("cyberpunk"));
    await unhover(item("cyberpunk"));
    expect(themeClasses()).toEqual(["theme-twitter"]);
    await hover(item("graphite"));
    expect(themeClasses()).toEqual(["theme-graphite"]);
    await unhover(item("graphite"));
    expect(themeClasses()).toEqual(["theme-twitter"]);
  });

  it("reverts when the menu closes while previewing", async () => {
    await mountWithTheme("twitter");
    await hover(item("cyberpunk"));
    await act(async () => {
      menu()!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(menu()).toBeNull();
    expect(themeClasses()).toEqual(["theme-twitter"]);
    expect(localStorage.getItem("color-theme")).toBe("twitter");
  });

  it("commits only on click, and closing afterwards does not revert it", async () => {
    await mountWithTheme("twitter");
    await hover(item("cyberpunk"));
    await act(async () => item("cyberpunk").click());
    expect(menu()).toBeNull();
    expect(themeClasses()).toEqual(["theme-cyberpunk"]);
    expect(localStorage.getItem("color-theme")).toBe("cyberpunk");
    expect(document.cookie).toContain("color-theme=cyberpunk");
  });

  it("previews on keyboard focus and reverts on blur", async () => {
    await mountWithTheme("twitter");
    await act(async () => item("bubblegum").focus());
    expect(themeClasses()).toEqual(["theme-bubblegum"]);
    await act(async () => item("bubblegum").blur());
    expect(themeClasses()).toEqual(["theme-twitter"]);
  });
});

describe("ThemesMenu font hover preview", () => {
  const item = (value: string) => document.querySelector<HTMLElement>(`[data-font-family="${value}"]`)!;
  const appFont = () => document.documentElement.style.getPropertyValue(APP_FONT_VAR);
  const hover = (el: HTMLElement) => act(async () => void el.dispatchEvent(new MouseEvent("pointerover", { bubbles: true })));
  const unhover = (el: HTMLElement) => act(async () => void el.dispatchEvent(new MouseEvent("pointerout", { bubbles: true, relatedTarget: document.body })));

  async function mountWithFont(value: string) {
    localStorage.setItem("fontFamily", value);
    document.documentElement.style.setProperty(APP_FONT_VAR, value === "system-default" ? "" : value);
    if (value === "system-default") document.documentElement.style.removeProperty(APP_FONT_VAR);
    await mount(<ThemesMenu />);
    await openWithKeyboard();
  }

  it("applies a font on hover without committing it", async () => {
    await mountWithFont("Inter");
    await hover(item("Lato"));
    expect(appFont()).toBe("Lato");
    expect(localStorage.getItem("fontFamily")).toBe("Inter");
    expect(mocks.saveAccountPreferences).not.toHaveBeenCalled();
  });

  it("keeps the checkmark on the current font while previewing", async () => {
    await mountWithFont("Inter");
    await hover(item("Lato"));
    expect(document.querySelector('[data-font-family][aria-checked="true"]')?.getAttribute("data-font-family")).toBe("Inter");
  });

  it("follows the pointer from item to item and reverts when it leaves", async () => {
    await mountWithFont("Inter");
    await hover(item("Lato"));
    await unhover(item("Lato"));
    expect(appFont()).toBe("Inter");
    await hover(item("Roboto"));
    expect(appFont()).toBe("Roboto");
    await unhover(item("Roboto"));
    expect(appFont()).toBe("Inter");
  });

  it("reverts when the menu closes while previewing", async () => {
    await mountWithFont("Inter");
    await hover(item("Lato"));
    await act(async () => {
      menu()!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(menu()).toBeNull();
    expect(appFont()).toBe("Inter");
    expect(localStorage.getItem("fontFamily")).toBe("Inter");
  });

  it("commits on click and keeps the font after leave", async () => {
    await mountWithFont("Inter");
    await hover(item("Lato"));
    await act(async () => item("Lato").click());
    expect(localStorage.getItem("fontFamily")).toBe("Lato");
    expect(appFont()).toBe("Lato");
    expect(menu()).not.toBeNull();
    await unhover(item("Lato"));
    expect(appFont()).toBe("Lato");
  });

  it("previews on keyboard focus and reverts on blur", async () => {
    await mountWithFont("Inter");
    await act(async () => item("Merriweather").focus());
    expect(appFont()).toBe("Merriweather");
    await act(async () => item("Merriweather").blur());
    expect(appFont()).toBe("Inter");
  });
});

describe("readActiveColorTheme", () => {
  it("reads the theme-<name> class and falls back to the default", () => {
    const root = document.createElement("html");
    expect(readActiveColorTheme(root)).toBe("nature");
    root.className = "dark theme-doom-64";
    expect(readActiveColorTheme(root)).toBe("doom-64");
    root.className = "theme-not-a-theme";
    expect(readActiveColorTheme(root)).toBe("nature");
  });

  it("recognises a saved custom theme class", async () => {
    const { upsertCustomTheme, createDefaultCustomTheme } = await import("../../../round/debate-round/src/state/customThemes");
    const custom = upsertCustomTheme(createDefaultCustomTheme("Docs Custom"));
    const root = document.createElement("html");
    root.className = `theme-${custom.id}`;
    expect(readActiveColorTheme(root)).toBe(custom.id);
  });
});

describe("ThemesMenu custom themes", () => {
  it("lists a saved custom theme beside the presets and applies it", async () => {
    const { upsertCustomTheme, createDefaultCustomTheme } = await import("../../../round/debate-round/src/state/customThemes");
    const custom = upsertCustomTheme({
      ...createDefaultCustomTheme("Sidebar Green"),
      light: { ...createDefaultCustomTheme().light, primary: "#00aa55" },
    });
    await mount(<ThemesMenu />);
    await openWithKeyboard();
    const row = document.querySelector<HTMLElement>(`[data-color-theme="${custom.id}"]`)!;
    expect(row).not.toBeNull();
    expect(row.textContent).toContain("Sidebar Green");
    await act(async () => {
      row.click();
    });
    expect(localStorage.getItem("color-theme")).toBe(custom.id);
    expect(document.documentElement.classList.contains(`theme-${custom.id}`)).toBe(true);
    expect(document.documentElement.style.getPropertyValue("--primary")).toBe("#00aa55");
  });

  it("opens the custom theme editor from Custom theme…", async () => {
    await mount(<ThemesMenu />);
    await openWithKeyboard();
    await act(async () => {
      document.querySelector<HTMLElement>("[data-create-custom-theme]")!.click();
    });
    expect(document.querySelector("[data-custom-theme-editor]")).not.toBeNull();
    expect(document.querySelector("[data-custom-theme-name]")).not.toBeNull();
  });
});
