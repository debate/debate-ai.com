/**
 * @file sidebar-display-title.ts
 * @description Display-only cleanup for docs/journal sidebar and nav labels.
 *
 * Stored MDX/meta titles keep their full wording (citations, page H1s). The
 * page tree that feeds the Learning sidebar, Fumadocs drawer, and
 * `/docs/api/docs-tree` drops the "Synergy Slayer" brand phrase so journal
 * article rows read as the paper topic only.
 */

/** Case-insensitive "synergy slayer", allowing any run of whitespace between the words. */
const SYNERGY_SLAYER = /synergy\s+slayer/gi;

/**
 * Strip the "Synergy Slayer" phrase from a sidebar/nav label and collapse leftover whitespace.
 * Non-strings (e.g. `<code>` wrappers from {@link pageTreeCodeTitles}) pass through unchanged.
 */
export function stripSynergySlayerDisplayTitle<T>(name: T): T {
  if (typeof name !== 'string') return name;
  const stripped = name.replace(SYNERGY_SLAYER, ' ').replace(/\s+/g, ' ').trim();
  return stripped as T;
}
