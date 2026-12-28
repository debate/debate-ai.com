/**
 * @fileoverview User-defined colour themes for Appearance settings.
 *
 * Presets live as `.theme-<name>.light|dark` blocks in `themes.css` and are
 * selected by writing a `THEME_NAMES` id to `localStorage`/`cookie`/`color_theme`.
 * Custom themes use the same selection path (`color-theme` = `custom-<slug>`)
 * but carry their own token palettes in `localStorage` under
 * {@link CUSTOM_THEMES_STORAGE_KEY}. When one is active, its colours are
 * written as inline CSS variables on `<html>` so they override the preset
 * stylesheet the same way a `.theme-*` class would.
 *
 * Signed in, the palettes follow the account as the `customThemes` tool-record
 * collection (`@debate-ai/research-evidence`'s `toolRecordCollections.ts`),
 * keyed by {@link CustomTheme.syncId}. Which theme is *selected* is saved
 * apart from them, in `user_settings.color_theme`, so its id can reach a device
 * before its palette does: see `state/accountColorTheme.ts`.
 *
 * @module state/customThemes
 */

/** localStorage key for the JSON array of {@link CustomTheme} records. */
export const CUSTOM_THEMES_STORAGE_KEY = "custom-themes";

/** Every custom theme id starts with this stem + a kebab slug (or random suffix). */
export const CUSTOM_THEME_ID_STEM = "custom-";

/**
 * Editable semantic tokens — the same roles presets set in `themes.css`.
 * Derived tokens (popover, sidebar, charts, input) are filled in by
 * {@link expandPaletteToCssVars} so a usable theme does not need every slot.
 */
export const CUSTOM_THEME_COLOR_KEYS = [
  "background",
  "foreground",
  "primary",
  "primaryForeground",
  "secondary",
  "secondaryForeground",
  "accent",
  "accentForeground",
  "muted",
  "mutedForeground",
  "card",
  "cardForeground",
  "border",
  "destructive",
  "ring",
] as const;

export type CustomThemeColorKey = (typeof CUSTOM_THEME_COLOR_KEYS)[number];

export type CustomThemePalette = Record<CustomThemeColorKey, string>;

export type CustomTheme = {
  /** Stable id written to `color-theme` — always starts with {@link CUSTOM_THEME_ID_STEM}. */
  id: string;
  /**
   * The id the account sync keys this theme by: the same value as `id`, present
   * only once `id` is unique across devices. A theme saved before themes synced
   * has none, because its id came from its name alone and another device may
   * hold a different theme under it; the sync leaves such a theme alone until
   * {@link upgradeCustomThemesForSync} gives it a unique id.
   */
  syncId?: string;
  /** Display name shown next to the presets in Appearance. */
  name: string;
  light: CustomThemePalette;
  dark: CustomThemePalette;
};

/** Labels for the colour pickers in the custom-theme editor. */
export const CUSTOM_THEME_COLOR_LABELS: Record<CustomThemeColorKey, string> = {
  background: "Background",
  foreground: "Foreground",
  primary: "Primary",
  primaryForeground: "Primary text",
  secondary: "Secondary",
  secondaryForeground: "Secondary text",
  accent: "Accent",
  accentForeground: "Accent text",
  muted: "Muted",
  mutedForeground: "Muted text",
  card: "Card",
  cardForeground: "Card text",
  border: "Border",
  destructive: "Destructive",
  ring: "Ring",
};

/** Nature light defaults — matches `.theme-nature.light` so a new custom theme starts usable. */
export const DEFAULT_CUSTOM_THEME_LIGHT: CustomThemePalette = {
  background: "#f8f5f0",
  foreground: "#3e2723",
  primary: "#2e7d32",
  primaryForeground: "#ffffff",
  secondary: "#e8f5e9",
  secondaryForeground: "#1b5e20",
  accent: "#c8e6c9",
  accentForeground: "#1b5e20",
  muted: "#f0e9e0",
  mutedForeground: "#6d4c41",
  card: "#f8f5f0",
  cardForeground: "#3e2723",
  border: "#e0d6c9",
  destructive: "#c62828",
  ring: "#2e7d32",
};

/** Nature dark defaults — matches `.theme-nature.dark`. */
export const DEFAULT_CUSTOM_THEME_DARK: CustomThemePalette = {
  background: "#1c2a1f",
  foreground: "#f0ebe5",
  primary: "#4caf50",
  primaryForeground: "#0a1f0c",
  secondary: "#3e4a3d",
  secondaryForeground: "#d7e0d6",
  accent: "#388e3c",
  accentForeground: "#f0ebe5",
  muted: "#2d3a2e",
  mutedForeground: "#d7cfc4",
  card: "#2d3a2e",
  cardForeground: "#f0ebe5",
  border: "#3e4a3d",
  destructive: "#c62828",
  ring: "#4caf50",
};

/** CSS custom properties {@link applyCustomThemeVars} may write (and must clear). */
export const CUSTOM_THEME_CSS_VARS = [
  "--background",
  "--foreground",
  "--card",
  "--card-foreground",
  "--popover",
  "--popover-foreground",
  "--primary",
  "--primary-foreground",
  "--secondary",
  "--secondary-foreground",
  "--muted",
  "--muted-foreground",
  "--accent",
  "--accent-foreground",
  "--destructive",
  "--destructive-foreground",
  "--border",
  "--input",
  "--ring",
  "--chart-1",
  "--chart-2",
  "--chart-3",
  "--chart-4",
  "--chart-5",
  "--sidebar",
  "--sidebar-foreground",
  "--sidebar-primary",
  "--sidebar-primary-foreground",
  "--sidebar-accent",
  "--sidebar-accent-foreground",
  "--sidebar-border",
  "--sidebar-ring",
] as const;

const HEX_RE = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

export function isCustomColorThemeId(value: unknown): value is string {
  return typeof value === "string" && value.startsWith(CUSTOM_THEME_ID_STEM) && /^[a-z0-9-]+$/.test(value);
}

export function isHexColor(value: unknown): value is string {
  return typeof value === "string" && HEX_RE.test(value);
}

function normalizeHex(value: string): string | null {
  if (!isHexColor(value)) return null;
  if (value.length === 4) {
    const [, r, g, b] = value;
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return value.toLowerCase();
}

function sanitizePalette(input: unknown, fallback: CustomThemePalette): CustomThemePalette {
  const record = input && typeof input === "object" && !Array.isArray(input) ? (input as Record<string, unknown>) : {};
  const out = { ...fallback };
  for (const key of CUSTOM_THEME_COLOR_KEYS) {
    const hex = typeof record[key] === "string" ? normalizeHex(record[key]) : null;
    if (hex) out[key] = hex;
  }
  return out;
}

function sanitizeTheme(input: unknown): CustomTheme | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const record = input as Record<string, unknown>;
  if (!isCustomColorThemeId(record.id)) return null;
  const name = typeof record.name === "string" ? record.name.trim().slice(0, 48) : "";
  if (!name) return null;
  return {
    id: record.id,
    ...(record.syncId === record.id ? { syncId: record.id } : {}),
    name,
    light: sanitizePalette(record.light, DEFAULT_CUSTOM_THEME_LIGHT),
    dark: sanitizePalette(record.dark, DEFAULT_CUSTOM_THEME_DARK),
  };
}

/** Slugify a display name into a kebab segment; empty when nothing usable remains. */
export function slugifyThemeName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
}

/**
 * Builds a `custom-<slug>-<random>` id. The random part keeps themes given the
 * same name on two devices apart, since both reach the same account.
 */
export function createCustomThemeId(name: string): string {
  const random = Array.from(crypto.getRandomValues(new Uint8Array(5)), (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${CUSTOM_THEME_ID_STEM}${slugifyThemeName(name) || "theme"}-${random}`;
}

export function createDefaultCustomTheme(name = "My theme"): CustomTheme {
  const id = createCustomThemeId(name);
  return {
    id,
    syncId: id,
    name: name.trim() || "My theme",
    light: { ...DEFAULT_CUSTOM_THEME_LIGHT },
    dark: { ...DEFAULT_CUSTOM_THEME_DARK },
  };
}

export function readCustomThemes(): CustomTheme[] {
  if (typeof localStorage === "undefined") return [];
  try {
    const raw = localStorage.getItem(CUSTOM_THEMES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const themes: CustomTheme[] = [];
    const seen = new Set<string>();
    for (const entry of parsed) {
      const theme = sanitizeTheme(entry);
      if (!theme || seen.has(theme.id)) continue;
      seen.add(theme.id);
      themes.push(theme);
    }
    return themes;
  } catch {
    return [];
  }
}

export function writeCustomThemes(themes: CustomTheme[]): void {
  if (typeof localStorage === "undefined") return;
  const cleaned = themes
    .map((theme) => sanitizeTheme(theme))
    .filter((theme): theme is CustomTheme => theme !== null);
  localStorage.setItem(CUSTOM_THEMES_STORAGE_KEY, JSON.stringify(cleaned));
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("custom-themes-changed"));
  }
}

/**
 * Gives every theme saved before themes synced a unique id and a
 * {@link CustomTheme.syncId}, so the account sync picks it up without
 * overwriting another device's theme of the same name. The selected theme
 * (`color-theme` and its cookie) follows its new id. Does nothing once every
 * theme has a `syncId`.
 */
export function upgradeCustomThemesForSync(): void {
  if (typeof localStorage === "undefined") return;
  const themes = readCustomThemes();
  if (themes.every((theme) => theme.syncId)) return;
  const newIds = new Map<string, string>();
  const upgraded = themes.map((theme) => {
    if (theme.syncId) return theme;
    const id = createCustomThemeId(theme.name);
    newIds.set(theme.id, id);
    return { ...theme, id, syncId: id };
  });
  try {
    localStorage.setItem(CUSTOM_THEMES_STORAGE_KEY, JSON.stringify(upgraded));
    const selected = newIds.get(localStorage.getItem("color-theme") ?? "");
    if (selected) {
      localStorage.setItem("color-theme", selected);
      document.cookie = `color-theme=${selected}; path=/; max-age=31536000`;
    }
  } catch {
    // Storage full or blocked — the themes stay as they were, unsynced.
    return;
  }
  // Only now, so a listener never sees the new ids with the old selection.
  window.dispatchEvent(new Event("custom-themes-changed"));
}

export function getCustomTheme(id: string): CustomTheme | null {
  return readCustomThemes().find((theme) => theme.id === id) ?? null;
}

/** Insert or replace a custom theme by id. */
export function upsertCustomTheme(theme: CustomTheme): CustomTheme {
  const cleaned = sanitizeTheme(theme);
  if (!cleaned) {
    throw new Error("Invalid custom theme");
  }
  const themes = readCustomThemes();
  const index = themes.findIndex((entry) => entry.id === cleaned.id);
  if (index >= 0) themes[index] = cleaned;
  else themes.push(cleaned);
  writeCustomThemes(themes);
  return cleaned;
}

export function deleteCustomTheme(id: string): void {
  writeCustomThemes(readCustomThemes().filter((theme) => theme.id !== id));
}

/**
 * Maps an editable palette onto the full set of CSS variables presets define,
 * mirroring card→popover and primary/accent→sidebar/chart fill-ins.
 */
export function expandPaletteToCssVars(palette: CustomThemePalette): Record<(typeof CUSTOM_THEME_CSS_VARS)[number], string> {
  return {
    "--background": palette.background,
    "--foreground": palette.foreground,
    "--card": palette.card,
    "--card-foreground": palette.cardForeground,
    "--popover": palette.card,
    "--popover-foreground": palette.cardForeground,
    "--primary": palette.primary,
    "--primary-foreground": palette.primaryForeground,
    "--secondary": palette.secondary,
    "--secondary-foreground": palette.secondaryForeground,
    "--muted": palette.muted,
    "--muted-foreground": palette.mutedForeground,
    "--accent": palette.accent,
    "--accent-foreground": palette.accentForeground,
    "--destructive": palette.destructive,
    "--destructive-foreground": palette.primaryForeground,
    "--border": palette.border,
    "--input": palette.border,
    "--ring": palette.ring,
    "--chart-1": palette.primary,
    "--chart-2": palette.accent,
    "--chart-3": palette.secondary,
    "--chart-4": palette.mutedForeground,
    "--chart-5": palette.destructive,
    "--sidebar": palette.muted,
    "--sidebar-foreground": palette.foreground,
    "--sidebar-primary": palette.primary,
    "--sidebar-primary-foreground": palette.primaryForeground,
    "--sidebar-accent": palette.accent,
    "--sidebar-accent-foreground": palette.accentForeground,
    "--sidebar-border": palette.border,
    "--sidebar-ring": palette.ring,
  };
}

export function clearCustomThemeVars(root: HTMLElement = document.documentElement): void {
  for (const prop of CUSTOM_THEME_CSS_VARS) {
    root.style.removeProperty(prop);
  }
}

export function applyCustomThemeVars(
  theme: CustomTheme,
  mode: "light" | "dark",
  root: HTMLElement = document.documentElement,
): void {
  const vars = expandPaletteToCssVars(mode === "dark" ? theme.dark : theme.light);
  for (const [prop, value] of Object.entries(vars)) {
    root.style.setProperty(prop, value);
  }
}

/** Resolves next-themes' light/dark class (or `theme` storage) for applying the right palette. */
export function resolveThemeMode(root: HTMLElement = document.documentElement): "light" | "dark" {
  if (root.classList.contains("dark")) return "dark";
  if (root.classList.contains("light")) return "light";
  try {
    const stored = localStorage.getItem("theme");
    if (stored === "dark") return "dark";
    if (stored === "light") return "light";
    if (stored === "system" && typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches) {
      return "dark";
    }
  } catch {
    // Storage blocked — fall through.
  }
  return "light";
}

/**
 * Inline script body for pre-paint: when `color-theme` is a custom id, paint
 * its CSS variables before hydration so there is no flash of the default palette.
 */
export function customThemeBootstrapScript(): string {
  const key = CUSTOM_THEMES_STORAGE_KEY;
  const stem = CUSTOM_THEME_ID_STEM;
  // Reads next-themes' `theme` key only to pick light vs dark CSS vars before paint.
  return `(function(){try{var t=localStorage.getItem('color-theme');if(!t||t.indexOf('${stem}')!==0)return;var raw=localStorage.getItem('${key}');if(!raw)return;var list=JSON.parse(raw);if(!Array.isArray(list))return;var theme=null;for(var i=0;i<list.length;i++){if(list[i]&&list[i].id===t){theme=list[i];break;}}if(!theme)return;var dark=document.documentElement.classList.contains('dark');if(!dark){try{var m=localStorage.getItem('theme');if(m==='dark')dark=true;else if(m==='system'&&window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches)dark=true;}catch(e){}}var pal=dark?theme.dark:theme.light;if(!pal||typeof pal!=='object')return;var r=document.documentElement;var get=function(k,fb){var v=pal[k];return typeof v==='string'&&/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(v)?v:fb;};var bg=get('background','#f8f5f0'),fg=get('foreground','#3e2723'),pr=get('primary','#2e7d32'),prf=get('primaryForeground','#ffffff'),se=get('secondary','#e8f5e9'),sef=get('secondaryForeground','#1b5e20'),ac=get('accent','#c8e6c9'),acf=get('accentForeground','#1b5e20'),mu=get('muted','#f0e9e0'),muf=get('mutedForeground','#6d4c41'),ca=get('card','#f8f5f0'),caf=get('cardForeground','#3e2723'),bo=get('border','#e0d6c9'),de=get('destructive','#c62828'),ri=get('ring','#2e7d32');var pairs=[['--background',bg],['--foreground',fg],['--card',ca],['--card-foreground',caf],['--popover',ca],['--popover-foreground',caf],['--primary',pr],['--primary-foreground',prf],['--secondary',se],['--secondary-foreground',sef],['--muted',mu],['--muted-foreground',muf],['--accent',ac],['--accent-foreground',acf],['--destructive',de],['--destructive-foreground',prf],['--border',bo],['--input',bo],['--ring',ri],['--chart-1',pr],['--chart-2',ac],['--chart-3',se],['--chart-4',muf],['--chart-5',de],['--sidebar',mu],['--sidebar-foreground',fg],['--sidebar-primary',pr],['--sidebar-primary-foreground',prf],['--sidebar-accent',ac],['--sidebar-accent-foreground',acf],['--sidebar-border',bo],['--sidebar-ring',ri]];for(var j=0;j<pairs.length;j++)r.style.setProperty(pairs[j][0],pairs[j][1]);}catch(e){}})();`;
}
