/**
 * @fileoverview Decides which colour theme a device shows once its account's
 * saved one (`user_settings.color_theme`) has loaded. Shared by the theme menus
 * (`useThemeState`) and `UserSettingsPanel`, so both settle on the same theme.
 *
 * Two things make this more than "the account wins" for custom themes:
 *
 * - A custom theme's palette syncs separately from the selection, so the
 *   account can name a theme this device doesn't hold yet.
 * - A custom theme picked while signed out, or before the account stored custom
 *   ids, was never sent. It stays until the user picks again, rather than being
 *   replaced by an account that never heard of it. {@link ACCOUNT_CUSTOM_THEME_KEY}
 *   is how such a pick is told from one the account has since moved on from.
 *
 * @module state/accountColorTheme
 */

import { getCustomTheme, isCustomColorThemeId } from "./customThemes";
import { canonicalizeColorTheme } from "./themeSettings";

/** localStorage key: the last custom theme id this browser knows the account held as its selection. */
export const ACCOUNT_CUSTOM_THEME_KEY = "color-theme-account";

/** `raw` as a theme this device can paint: a preset, or a custom theme whose palette is here. */
export function usableColorTheme(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const preset = canonicalizeColorTheme(raw);
  if (preset) return preset;
  return isCustomColorThemeId(raw) && getCustomTheme(raw) ? raw : null;
}

/** Records that the account holds `colorTheme` as its selection. Presets need no record: the account always wins over them. */
export function markColorThemeOnAccount(colorTheme: string): void {
  if (!isCustomColorThemeId(colorTheme)) return;
  try {
    localStorage.setItem(ACCOUNT_CUSTOM_THEME_KEY, colorTheme);
  } catch {
    // Storage full or blocked: the theme is treated as a pick the account hasn't seen.
  }
}

export type AccountColorThemeChoice = {
  /** The theme to show, or `null` to keep the one already showing. */
  colorTheme: string | null;
  /** The account's custom theme, when its palette isn't on this device yet. */
  waitingFor: string | null;
};

/**
 * Picks between the account's saved theme and the one showing here. The
 * account's wins, except over a custom theme it was never sent.
 */
export function chooseAccountColorTheme(account: unknown, local: string | null): AccountColorThemeChoice {
  const keepLocal = { colorTheme: null, waitingFor: null };
  if (typeof account !== "string") return keepLocal;
  if (
    local !== account &&
    isCustomColorThemeId(local) &&
    getCustomTheme(local) &&
    localStorage.getItem(ACCOUNT_CUSTOM_THEME_KEY) !== local
  ) {
    return keepLocal;
  }
  const usable = usableColorTheme(account);
  if (usable) return { colorTheme: usable, waitingFor: null };
  return isCustomColorThemeId(account) ? { colorTheme: null, waitingFor: account } : keepLocal;
}
