import { afterEach, describe, expect, it, vi } from "vite-plus/test";

afterEach(() => {
  vi.doUnmock("../src/editor/ribbon-groups");
  vi.doUnmock("../src/editor/ribbon-availability");
  vi.doUnmock("../src/editor/plugin-registry");
  vi.resetModules();
});

describe("menu bar categories", () => {
  it("reports which categories have something to offer", async () => {
    const mod = await import("../src/react/menu-bar-categories");
    const { MENU_BAR_CATEGORIES, isMenuBarCategoryPopulated } = mod;
    const read = MENU_BAR_CATEGORIES.find((c) => c.includesReadAloud);
    if (read) expect(isMenuBarCategoryPopulated(read)).toBe(true);
    const plugins = MENU_BAR_CATEGORIES.find((c) => c.includesPluginCommands)!;
    expect(isMenuBarCategoryPopulated(plugins)).toBe(false);
    expect(isMenuBarCategoryPopulated({ title: "Nothing", groupTitles: ["No such group"] })).toBe(false);
  });

  it("counts a plugin command as something to offer", async () => {
    vi.doMock("../src/editor/plugin-registry", () => ({ pluginCommandIds: () => ["p1"] }));
    const { MENU_BAR_CATEGORIES, isMenuBarCategoryPopulated } = await import("../src/react/menu-bar-categories");
    expect(isMenuBarCategoryPopulated(MENU_BAR_CATEGORIES.find((c) => c.includesPluginCommands)!)).toBe(true);
  });

  it("places Window and drops the retired Card cutter group", async () => {
    const { MENU_BAR_CATEGORIES } = await import("../src/react/menu-bar-categories");
    const placed = MENU_BAR_CATEGORIES.flatMap((c) => c.groupTitles);
    expect(placed).toContain("Window");
    expect(placed).not.toContain("Card cutter");
    expect(MENU_BAR_CATEGORIES.find((c) => c.title === "Panes")?.groupTitles).toContain("Window");
  });

  it("refuses to load when the categories and ribbon groups drift apart", async () => {
    vi.doMock("../src/editor/ribbon-groups", () => ({
      RIBBON_GROUPS: [{ title: "Brand new group", commands: [] }],
    }));
    await expect(import("../src/react/menu-bar-categories")).rejects.toThrow(/mismatch[\s\S]*missing[\s\S]*unknown ribbon-group title/);
  });
});
