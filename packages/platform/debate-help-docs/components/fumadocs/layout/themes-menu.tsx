'use client';
/**
 * @file themes-menu.tsx
 * @description The docs header's "Appearance" dropdown, in place of Fumadocs'
 * own light/dark switch (and of the old standalone Zoom toolbar button).
 *
 * Order inside the menu: Zoom, light/dark/system, every colour theme in the
 * app's registry (`THEME_NAMES`, via `themeNames` in debate-webview's
 * `ThemeDropdown`), then fonts. Theme and font choices go through the app's
 * own storage (`useThemeState`, `setLocalFontFamily`), so docs and app always
 * agree. Zoom uses `lib/docs-zoom.ts` and scales only `[data-docs-zoom]`.
 *
 * Hovering (or keyboard-highlighting) a colour theme previews it live through
 * the hook's `handleThemePreview` / `handlePreviewEnd` — the same pair the
 * app's dock and sidebar theme menus use. Font items preview the same way via
 * `applyFontFamily` (without writing localStorage); only a click commits.
 * Previews revert when the pointer or focus leaves the item or the menu closes.
 *
 * Two looks: `toolbar` (a large icon over a small label, for the header's
 * button group, wrapped by the caller in a `ToolbarItem` tooltip) and `icon`
 * (a plain icon button, for the narrow header).
 *
 * The icon is Lucide's `swatch-book`.
 */
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { Check, Monitor, Moon, Sun, SwatchBook } from 'lucide-react';
import {
  applyFontFamily,
  DEFAULT_FONT_FAMILY,
  DEFAULT_THEME_SETTINGS,
  FONT_OPTIONS,
  fetchUserSettings,
  isCustomColorThemeId,
  readCustomThemes,
  readLocalFontFamily,
  saveUserSettings,
  setLocalFontFamily,
} from '@debate-ai/round';
import {
  formatThemeName,
  themeColors,
  themeNames,
  useThemeState,
} from '@debate-ai/webview/components/theme/ThemeDropdown';
import {
  CreateCustomThemeItemContent,
  CustomThemeRowActions,
  useCustomThemeEditor,
} from '@debate-ai/webview/components/theme/CustomThemeMenuSection';
import { DocsZoomMenuItems } from '../../guides/zoom-button';
import { cn } from '../../../lib/utils';

/** The colour theme the app falls back to when <html> carries no `theme-*` class (guest default). */
export const DEFAULT_COLOR_THEME = DEFAULT_THEME_SETTINGS.colorTheme;

/** The modes the menu offers, in order: next-themes' `light`, `dark` and `system`. */
export const THEME_MODE_OPTIONS = [
  { value: 'light', label: 'Light', Icon: Sun },
  { value: 'dark', label: 'Dark', Icon: Moon },
  { value: 'system', label: 'System', Icon: Monitor },
] as const;

/** The colour theme named by the `theme-<name>` class on `root`, if it is one the app knows. */
export function readActiveColorTheme(root: Element): string {
  for (const name of themeNames) {
    if (root.classList.contains(`theme-${name}`)) return name;
  }
  for (const custom of readCustomThemes()) {
    if (root.classList.contains(`theme-${custom.id}`)) return custom.id;
  }
  for (const className of root.classList) {
    if (className.startsWith('theme-')) {
      const id = className.slice('theme-'.length);
      if (isCustomColorThemeId(id)) return id;
    }
  }
  return DEFAULT_COLOR_THEME;
}

function subscribeToRootClass(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  return () => observer.disconnect();
}

/**
 * The active colour theme, read off <html>. Every part of the app that picks a
 * theme (this menu, the dock's Themes submenu, the account sync) ends by
 * setting that class, so reading it keeps two menus on one page in step —
 * the header shows one per breakpoint — where each hook's own state would not.
 */
function useActiveColorTheme(): string {
  return useSyncExternalStore(
    subscribeToRootClass,
    () => readActiveColorTheme(document.documentElement),
    () => DEFAULT_COLOR_THEME,
  );
}

function subscribeToFontFamily(onChange: () => void) {
  window.addEventListener('client-config-changed', onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener('client-config-changed', onChange);
    window.removeEventListener('storage', onChange);
  };
}

/** The active font family, kept in step with Settings and theme resets. */
function useActiveFontFamily(): string {
  return useSyncExternalStore(subscribeToFontFamily, readLocalFontFamily, () => DEFAULT_FONT_FAMILY);
}

const itemClass =
  'relative flex cursor-pointer select-none items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-hidden data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground data-[state=checked]:font-medium';

function Swatches({ name }: { name: string }) {
  const colors = themeColors[name];
  if (!colors) return <span aria-hidden className="size-3 shrink-0" />;
  return (
    <span aria-hidden className="flex shrink-0 items-center gap-1">
      <span className="size-3 rounded-full border border-black/10" style={{ backgroundColor: colors.primary }} />
      <span className="size-3 rounded-full border border-black/10" style={{ backgroundColor: colors.secondary }} />
    </span>
  );
}

export function ThemesMenu({
  variant = 'toolbar',
  className,
  onOpenChange,
}: {
  variant?: 'toolbar' | 'icon';
  className?: string;
  onOpenChange?: (open: boolean) => void;
}) {
  const {
    mounted,
    mode,
    setMode,
    handleThemeChange,
    handleThemePreview,
    handlePreviewEnd,
    customThemes,
    refreshCustomThemes,
    removeCustomTheme,
  } = useThemeState();
  const colorTheme = useActiveColorTheme();
  const fontFamily = useActiveFontFamily();
  // Whether `/api/settings` resolved (signed in), so font picks can sync like Settings.
  const remoteAvailable = useRef(false);
  // The theme in force when the menu opened. <html> carries the previewed theme
  // while hovering, so the checkmark must not follow it.
  const [committedTheme, setCommittedTheme] = useState<string | null>(null);
  // The font in force when the menu opened (updated on click). `--app-font` is
  // overwritten while hovering a font option, so leave/close must restore this.
  const committedFontRef = useRef(DEFAULT_FONT_FAMILY);
  const currentMode = mounted ? (mode ?? 'light') : '';
  const currentColor = mounted ? (committedTheme ?? colorTheme) : '';
  const currentFont = mounted ? fontFamily : '';

  const { openCreate, openEdit, dialog: customThemeDialog } = useCustomThemeEditor((saved) => {
    refreshCustomThemes();
    handleThemeChange(saved.id);
    setCommittedTheme(saved.id);
  });

  useEffect(() => {
    let cancelled = false;
    fetchUserSettings()
      .then((remote) => {
        if (cancelled || !remote) return;
        remoteAvailable.current = true;
      })
      .catch(() => {
        // Signed out or unreachable — font stays local-only.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleOpenChange = (open: boolean) => {
    if (open) {
      setCommittedTheme(readActiveColorTheme(document.documentElement));
      committedFontRef.current = readLocalFontFamily();
    } else {
      handlePreviewEnd();
      applyFontFamily(committedFontRef.current);
      setCommittedTheme(null);
    }
    onOpenChange?.(open);
  };

  const handleFontChange = (value: string) => {
    committedFontRef.current = value;
    setLocalFontFamily(value);
    if (remoteAvailable.current) {
      saveUserSettings({ fontFamily: value }).catch(() => {
        // Best-effort — the change already applied locally.
      });
    }
  };

  /** Live-preview a font without writing storage — only a click commits. */
  const handleFontPreview = (value: string) => {
    applyFontFamily(value);
  };

  const handleFontPreviewEnd = () => {
    applyFontFamily(committedFontRef.current);
  };

  return (
    <DropdownMenu.Root onOpenChange={handleOpenChange}>
      <DropdownMenu.Trigger asChild>
        {variant === 'toolbar' ? (
          <button type="button" aria-label="Appearance" data-themes-trigger="" className={className}>
            <SwatchBook aria-hidden />
            <span>Appearance</span>
          </button>
        ) : (
          <button
            type="button"
            aria-label="Appearance"
            title="Appearance"
            data-themes-trigger=""
            className={cn(
              'inline-flex size-8 items-center justify-center rounded-md text-fd-muted-foreground transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground aria-expanded:bg-fd-accent aria-expanded:text-fd-accent-foreground [&_svg]:size-5',
              className,
            )}
          >
            <SwatchBook aria-hidden />
          </button>
        )}
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          side="bottom"
          sideOffset={8}
          collisionPadding={12}
          avoidCollisions
          aria-label="Appearance"
          data-themes-menu=""
          className="z-[100] max-h-[min(34rem,var(--radix-dropdown-menu-content-available-height,calc(100dvh-1.5rem)))] w-56 overflow-y-auto rounded-md border bg-popover p-1 text-popover-foreground shadow-md"
        >
          <DocsZoomMenuItems />
          <DropdownMenu.Separator className="-mx-1 my-1 h-px bg-border" />
          <DropdownMenu.Label className="px-2 py-1.5 text-xs font-semibold text-muted-foreground">Theme mode</DropdownMenu.Label>
          <DropdownMenu.RadioGroup value={currentMode} onValueChange={(value) => setMode(value as 'light' | 'dark' | 'system')}>
            {THEME_MODE_OPTIONS.map(({ value, label, Icon }) => (
              <DropdownMenu.RadioItem
                key={value}
                value={value}
                className={itemClass}
                data-theme-mode={value}
                onSelect={(event) => event.preventDefault()}
              >
                <Icon aria-hidden className="size-4 shrink-0" />
                <span className="flex-1">{label}</span>
                <DropdownMenu.ItemIndicator>
                  <Check aria-hidden className="size-4" />
                </DropdownMenu.ItemIndicator>
              </DropdownMenu.RadioItem>
            ))}
          </DropdownMenu.RadioGroup>
          <DropdownMenu.Separator className="-mx-1 my-1 h-px bg-border" />
          <DropdownMenu.Label className="px-2 py-1.5 text-xs font-semibold text-muted-foreground">Color theme</DropdownMenu.Label>
          <DropdownMenu.RadioGroup value={currentColor} onValueChange={handleThemeChange}>
            {themeNames.map((name) => (
              <DropdownMenu.RadioItem
                key={name}
                value={name}
                className={itemClass}
                data-color-theme={name}
                onPointerEnter={() => handleThemePreview(name)}
                onFocus={() => handleThemePreview(name)}
                onPointerLeave={handlePreviewEnd}
                onBlur={handlePreviewEnd}
              >
                <Swatches name={name} />
                <span className="flex-1">{formatThemeName(name)}</span>
                <DropdownMenu.ItemIndicator>
                  <Check aria-hidden className="size-4" />
                </DropdownMenu.ItemIndicator>
              </DropdownMenu.RadioItem>
            ))}
          </DropdownMenu.RadioGroup>
          <DropdownMenu.Separator className="-mx-1 my-1 h-px bg-border" />
          <DropdownMenu.Label className="px-2 py-1.5 text-xs font-semibold text-muted-foreground">Custom</DropdownMenu.Label>
          {(customThemes ?? []).map((theme) => (
            <DropdownMenu.Item
              key={theme.id}
              className={cn(itemClass, currentColor === theme.id && 'font-medium')}
              data-color-theme={theme.id}
              onSelect={(event) => {
                event.preventDefault();
                handleThemeChange(theme.id);
                setCommittedTheme(theme.id);
              }}
              onPointerEnter={() => handleThemePreview(theme.id)}
              onFocus={() => handleThemePreview(theme.id)}
              onPointerLeave={handlePreviewEnd}
              onBlur={handlePreviewEnd}
            >
              <CustomThemeRowActions
                theme={theme}
                selected={currentColor === theme.id}
                onEdit={() => openEdit(theme)}
                onDelete={() => {
                  removeCustomTheme(theme.id);
                  if (committedTheme === theme.id) setCommittedTheme(DEFAULT_COLOR_THEME);
                }}
              />
            </DropdownMenu.Item>
          ))}
          <DropdownMenu.Item
            className={itemClass}
            data-create-custom-theme=""
            onSelect={(event) => {
              event.preventDefault();
              openCreate();
            }}
          >
            <CreateCustomThemeItemContent />
          </DropdownMenu.Item>
          {customThemeDialog}
          <DropdownMenu.Separator className="-mx-1 my-1 h-px bg-border" />
          <DropdownMenu.Label className="px-2 py-1.5 text-xs font-semibold text-muted-foreground">Font</DropdownMenu.Label>
          <DropdownMenu.RadioGroup value={currentFont} onValueChange={handleFontChange}>
            {FONT_OPTIONS.map(({ name, value }) => (
              <DropdownMenu.RadioItem
                key={value}
                value={value}
                className={itemClass}
                data-font-family={value}
                style={{ fontFamily: value === DEFAULT_FONT_FAMILY ? undefined : value }}
                onSelect={(event) => event.preventDefault()}
                onPointerEnter={() => handleFontPreview(value)}
                onFocus={() => handleFontPreview(value)}
                onPointerLeave={handleFontPreviewEnd}
                onBlur={handleFontPreviewEnd}
              >
                <span className="flex-1 truncate">{name}</span>
                <DropdownMenu.ItemIndicator>
                  <Check aria-hidden className="size-4" />
                </DropdownMenu.ItemIndicator>
              </DropdownMenu.RadioItem>
            ))}
          </DropdownMenu.RadioGroup>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
