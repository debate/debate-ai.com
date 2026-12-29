/**
 * Menu-bar categories for `MenuBar.tsx` — the dropdown menus (File / Speech /
 * Card / Edit / Format / …) stacked above Debate Editor's own toolbar.
 *
 * The toolbar itself is a Word-style ribbon (`#ribbon-tabs` + `#ribbon-strip`,
 * see `ribbon-template.ts`) with labeled Lucide icon groups paged into tabs.
 * This file is the one bucketing of Debate Editor's ~30 `RIBBON_GROUPS` into
 * browsable menus, so every ribbon command — including the many the strip
 * has no button for — is reachable from a labeled dropdown.
 *
 * The drift guard at the bottom (mirroring `ribbon-groups.ts`'s own) keeps
 * the mapping exhaustive: every `RIBBON_GROUPS` title appears in exactly one
 * category, so a group upstream adds can't silently go missing from the menu.
 *
 * One category isn't a `RIBBON_GROUPS` bucket: Plugins is flagged
 * `includesPluginCommands` and lists the runtime plugin registry. (There is
 * no Workspace menu: the app's own sidebar already links every tool, and
 * the quick-card palette's `t` prefix still searches `WORKSPACE_LINKS`.)
 */

import { RIBBON_GROUPS } from '../editor/ribbon-groups.js';
import { isRibbonCommandAvailable } from '../editor/ribbon-availability.js';
import { pluginCommandIds } from '../editor/plugin-registry.js';

export interface MenuBarCategory {
  title: string;
  /** `RIBBON_GROUPS[].title` values that render as labeled sections,
   *  in this order, inside this category's dropdown. */
  groupTitles: string[];
  /** When true, this category's dropdown also lists every currently
   *  registered plugin command, one labeled section per plugin, after
   *  any `groupTitles` sections. Plugin commands live outside
   *  `RIBBON_GROUPS` entirely, so this is the only way one reaches the
   *  menu bar. */
  includesPluginCommands?: boolean;
  /** When true, this category's dropdown opens with a Read aloud section
   *  holding "Read whole document aloud" (card-hover-actions.ts), which is
   *  not a ribbon command. */
  includesReadAloud?: boolean;
}

/** Ordered left→right along the menu bar. */
export const MENU_BAR_CATEGORIES: MenuBarCategory[] = [
  { title: 'File', groupTitles: ['File', 'Collaboration'] },
  { title: 'Speech', groupTitles: ['Speech', 'Dropzone / Send and Receive Cards'] },
  { title: 'Card', groupTitles: ['Quick Cards', 'Structural styles', 'Numbering', 'Condense'] },
  { title: 'Edit', groupTitles: ['Editing utilities', 'Find', 'Navigate', 'Search', 'Select', 'Comments'] },
  { title: 'Format', groupTitles: ['Character styles', 'Inline formatting'] },
  { title: 'Color', groupTitles: ['Highlight tools', 'Color pickers & menus'] },
  { title: 'AI', groupTitles: ['AI'] },
  { title: 'View', groupTitles: ['View', 'Reading'], includesReadAloud: true },
  { title: 'Panes', groupTitles: ['Multi-pane workspace', 'Window', 'Zoom & scale'] },
  // Table (the old Insert menu) sits in Tools. The Timer group is left
  // out of the menu bar on purpose; see HIDDEN_GROUP_TITLES.
  { title: 'Tools', groupTitles: ['Table', 'Diagnostics', 'Learn', 'Cleanup', 'Voice'] },
  { title: 'Flow', groupTitles: ['Flow'] },
  { title: 'Plugins', groupTitles: [], includesPluginCommands: true },
];

/** `RIBBON_GROUPS` titles deliberately kept off the menu bar. The Debate
 *  Editor shows no timer anywhere in its toolbar (no strip panel, no menu
 *  section); the app has its own timer pages. */
export const HIDDEN_GROUP_TITLES: readonly string[] = ['Timer'];

/** Whether a category has anything to offer on this host right now. An
 *  empty one is left off the menu bar rather than opening onto "No commands
 *  available" — Flow off Windows, AI in a Lite build, Plugins until a plugin
 *  registers a command. */
export function isMenuBarCategoryPopulated(category: MenuBarCategory): boolean {
  if (category.includesPluginCommands && pluginCommandIds().length > 0) return true;
  if (category.includesReadAloud) return true;
  return category.groupTitles.some((title) =>
    (RIBBON_GROUPS.find((g) => g.title === title)?.commands ?? []).some((id) => isRibbonCommandAvailable(id)),
  );
}

(function assertCategoriesCoverGroups(): void {
  const placed = new Set<string>(HIDDEN_GROUP_TITLES);
  const duplicates: string[] = [];
  for (const category of MENU_BAR_CATEGORIES) {
    for (const title of category.groupTitles) {
      if (placed.has(title)) duplicates.push(title);
      placed.add(title);
    }
  }
  const allGroupTitles = RIBBON_GROUPS.map((g) => g.title);
  const missing = allGroupTitles.filter((t) => !placed.has(t));
  const extra = [...placed].filter((t) => !allGroupTitles.includes(t));
  const problems: string[] = [];
  if (missing.length > 0) problems.push(`missing from MENU_BAR_CATEGORIES: ${missing.join(', ')}`);
  if (extra.length > 0) problems.push(`unknown ribbon-group title: ${extra.join(', ')}`);
  if (duplicates.length > 0) problems.push(`listed in multiple categories: ${duplicates.join(', ')}`);
  if (problems.length > 0) {
    throw new Error(`menu-bar-categories / RIBBON_GROUPS mismatch:\n  - ${problems.join('\n  - ')}`);
  }
})();
