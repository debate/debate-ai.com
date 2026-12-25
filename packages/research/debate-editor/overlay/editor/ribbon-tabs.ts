/**
 * Word-style ribbon tabs: the strip's panels are paged into three tabs —
 * Debate (the former Home ribbon, minus Standard), Standard (font, paragraph,
 * and dialogs), and More (every other group, merged into one compact
 * two-row panel). The Debate tab keeps the `home` id so a stored selection
 * of Home still opens it. Every control stays in the DOM so the engine's
 * `getElementById` wiring and settings that toggle `hidden` on a panel
 * keep working — inactive tabpanels are only `hidden`.
 */

export const RIBBON_TAB_IDS = ['home', 'standard', 'more'] as const;

export type RibbonTabId = (typeof RIBBON_TAB_IDS)[number];

export const RIBBON_TAB_LABELS: Record<RibbonTabId, string> = {
  home: 'Debate',
  standard: 'Standard',
  more: 'More',
};

/** Tabs from the old six-tab ribbon; a stored one now opens More. */
const LEGACY_TAB_IDS = ['insert', 'format', 'speech', 'view', 'tools'];

const STORAGE_KEY = 'dec-ribbon-tab';

function isRibbonTabId(value: string | null | undefined): value is RibbonTabId {
  return value != null && (RIBBON_TAB_IDS as readonly string[]).includes(value);
}

/** Apply the selected tab: show its panel, hide the others, sync aria. */
export function selectRibbonTab(tab: RibbonTabId, root: ParentNode = document): void {
  const tabs = root.querySelectorAll<HTMLElement>('#ribbon-tabs [role="tab"][data-ribbon-tab]');
  for (const el of tabs) {
    const id = el.getAttribute('data-ribbon-tab');
    const selected = id === tab;
    el.setAttribute('aria-selected', selected ? 'true' : 'false');
    el.tabIndex = selected ? 0 : -1;
  }
  const panels = root.querySelectorAll<HTMLElement>('#ribbon-strip [role="tabpanel"][data-ribbon-panel]');
  for (const panel of panels) {
    const id = panel.getAttribute('data-ribbon-panel');
    if (id === tab) panel.removeAttribute('hidden');
    else panel.setAttribute('hidden', '');
  }
  try {
    localStorage.setItem(STORAGE_KEY, tab);
  } catch {
    /* private mode / SSR */
  }
}

function readStoredTab(): RibbonTabId {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (isRibbonTabId(stored)) return stored;
    if (stored != null && LEGACY_TAB_IDS.includes(stored)) return 'more';
  } catch {
    /* ignore */
  }
  return 'home';
}

/**
 * Wire the tablist. Safe to call once the ribbon markup is in the document.
 * Returns an unsubscriber for tests / hot reload.
 */
/** Keep #app / the nav pane below the painted ribbon. Debate can wrap onto
 *  a second group row, and the menu strip is its own row, so a fixed
 *  token otherwise leaves the document under the toolbar. */
export function syncRibbonHeight(root: ParentNode = document): void {
  const ribbon =
    root instanceof Element && root.id === 'ribbon'
      ? root
      : root.querySelector('#ribbon');
  if (!(ribbon instanceof HTMLElement)) return;
  const height = Math.ceil(ribbon.getBoundingClientRect().height);
  if (height <= 0) return;
  const host = ribbon.closest('.dec-cardmirror-root') ?? ribbon;
  if (host instanceof HTMLElement) host.style.setProperty('--ribbon-height', `${height}px`);
}

export function initRibbonTabs(root: ParentNode = document): () => void {
  const tablist = root.querySelector('#ribbon-tabs');
  if (!tablist) return () => {};

  const tabs = [...tablist.querySelectorAll<HTMLElement>('[role="tab"][data-ribbon-tab]')];
  if (tabs.length === 0) return () => {};

  const onClick = (event: Event): void => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const tab = target.closest<HTMLElement>('[role="tab"][data-ribbon-tab]');
    if (!tab || !tablist.contains(tab)) return;
    const id = tab.getAttribute('data-ribbon-tab');
    if (!isRibbonTabId(id)) return;
    selectRibbonTab(id, root);
  };

  const onKeyDown = (event: Event): void => {
    if (!(event instanceof KeyboardEvent)) return;
    const current = tabs.findIndex((t) => t.getAttribute('aria-selected') === 'true');
    if (current < 0) return;
    let next = current;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (current + 1) % tabs.length;
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (current - 1 + tabs.length) % tabs.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = tabs.length - 1;
    else return;
    event.preventDefault();
    const id = tabs[next]!.getAttribute('data-ribbon-tab');
    if (!isRibbonTabId(id)) return;
    selectRibbonTab(id, root);
    tabs[next]!.focus();
  };

  tablist.addEventListener('click', onClick);
  tablist.addEventListener('keydown', onKeyDown);
  selectRibbonTab(readStoredTab(), root);

  const ribbon = root.querySelector('#ribbon');
  const onTabOrResize = (): void => syncRibbonHeight(root);
  tablist.addEventListener('click', onTabOrResize);
  window.addEventListener('resize', onTabOrResize);
  const resizeObserver =
    ribbon instanceof HTMLElement && typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(onTabOrResize)
      : null;
  if (ribbon instanceof HTMLElement) resizeObserver?.observe(ribbon);
  syncRibbonHeight(root);

  return () => {
    tablist.removeEventListener('click', onClick);
    tablist.removeEventListener('keydown', onKeyDown);
    tablist.removeEventListener('click', onTabOrResize);
    window.removeEventListener('resize', onTabOrResize);
    resizeObserver?.disconnect();
  };
}
