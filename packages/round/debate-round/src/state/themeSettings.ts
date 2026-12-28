/**
 * @fileoverview Account-linked color-theme/light-dark preference — TODO.md
 * idea #17 ("User Settings — account-linked debate preferences"), follow-up
 * (2). Pure validation/merge helpers shared by the `/api/settings` D1-backed
 * route (`apps/debate-ai.com`) and `components/theme/ThemeDropdown.tsx`'s
 * `useThemeState` hook, mirroring `state/userSettings.ts`'s split so both
 * sides validate a patch identically.
 *
 * `THEME_NAMES` is the single source of truth for which color-theme values
 * are valid — `ThemeDropdown.tsx` re-exports it instead of keeping its own
 * copy, so the picker UI and the account-sync validator can never drift.
 *
 * A custom theme's id (`state/customThemes.ts`) is accepted too, by shape only:
 * its palette syncs separately, so the server can't tell whether it exists. A
 * client that can't find the palette keeps the theme it has.
 *
 * @module state/themeSettings
 */

import { isCustomColorThemeId } from "./customThemes";

/** Registry of all available colour theme names. Mirrors the theme CSS classes in `app/themes.css`. */
export const THEME_NAMES = [
  "new-york",
  "modern-minimal",
  "elegant-luxury",
  "cyberpunk",
  "twitter",
  "mocha-mousse",
  "amethyst-haze",
  "notebook",
  "doom-64",
  "catppuccin",
  "graphite",
  "perpetuity",
  "kodama-grove",
  "cosmic-night",
  "tangerine",
  "nature",
  "bold-tech",
  "amber-minimal",
  "supabase",
  "neo-brutalism",
  "quantum-rose",
  "solar-dusk",
  "bubblegum",
  "pink-lemonade",
  "claymorphism",
  "pastel-dreams",
] as const;

/**
 * Brief-lived alias from when the New York theme was labelled "Debate AI"
 * (`31655397f`). Stored prefs still carrying that id resolve to `new-york`.
 */
const COLOR_THEME_ALIASES: Record<string, (typeof THEME_NAMES)[number]> = {
  "debate-ai": "new-york",
};

/** Valid `next-themes` mode values — matches what `ThemeProvider`'s `attribute="class"` setup accepts. */
export const THEME_MODES = ["light", "dark", "system"] as const;
export type ThemeMode = (typeof THEME_MODES)[number];

export type ThemeSettingsPayload = {
  colorTheme: string;
  themeMode: ThemeMode;
};

/** Mirrors `app/layout.tsx`'s `<ThemeProvider defaultTheme="light">` and `ThemeDropdown.tsx`'s guest/local-storage fallback. */
export const DEFAULT_THEME_SETTINGS: ThemeSettingsPayload = {
  colorTheme: "nature",
  themeMode: "light",
};

/** Maps a stored or wire theme id onto a current `THEME_NAMES` entry when one exists. */
export function canonicalizeColorTheme(value: unknown): string | null {
  if (typeof value !== "string") return null;
  if ((THEME_NAMES as readonly string[]).includes(value)) return value;
  return COLOR_THEME_ALIASES[value] ?? null;
}

export function isValidColorTheme(value: unknown): value is string {
  return canonicalizeColorTheme(value) !== null;
}

/** Longest custom theme id the account stores; `createCustomThemeId` makes at most 50 characters. */
const MAX_CUSTOM_THEME_ID_LENGTH = 64;

/** The `colorTheme` to store for an untrusted value: a registered preset, or a well-formed custom theme id. */
function normalizeStoredColorTheme(value: unknown): string | null {
  const preset = canonicalizeColorTheme(value);
  if (preset) return preset;
  return isCustomColorThemeId(value) && value.length <= MAX_CUSTOM_THEME_ID_LENGTH ? value : null;
}

export function isValidThemeMode(value: unknown): value is ThemeMode {
  return typeof value === "string" && (THEME_MODES as readonly string[]).includes(value);
}

export type ThemeSettingsPatchResult = {
  /** Only the fields present in `input` *and* valid. */
  valid: Partial<ThemeSettingsPayload>;
  /** One message per rejected or malformed field. */
  errors: string[];
};

/**
 * Validates an untrusted (e.g. parsed request-body JSON) patch against
 * `THEME_NAMES` (or a custom theme id) and `THEME_MODES`. Unknown/extra fields are ignored; a
 * present-but-invalid field is dropped into `errors` rather than silently
 * clamped, matching `normalizeUserSettingsPatch`'s convention.
 */
export function normalizeThemeSettingsPatch(input: unknown): ThemeSettingsPatchResult {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    return { valid: {}, errors: ["Request body must be a JSON object."] };
  }

  const record = input as Record<string, unknown>;
  const valid: Partial<ThemeSettingsPayload> = {};
  const errors: string[] = [];

  if ("colorTheme" in record) {
    const colorTheme = normalizeStoredColorTheme(record.colorTheme);
    if (colorTheme) {
      valid.colorTheme = colorTheme;
    } else {
      errors.push(`"colorTheme" must be a custom theme id or one of: ${THEME_NAMES.join(", ")}.`);
    }
  }

  if ("themeMode" in record) {
    if (isValidThemeMode(record.themeMode)) {
      valid.themeMode = record.themeMode;
    } else {
      errors.push(`"themeMode" must be one of: ${THEME_MODES.join(", ")}.`);
    }
  }

  return { valid, errors };
}
