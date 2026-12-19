/**
 * Word-style ribbon tabs: the strip's panels are paged into named tabs
 * (Home / Insert / Format / Speech / View / Tools). Every control stays in
 * the DOM so the engine's `getElementById` wiring and settings that toggle
 * `hidden` on a panel keep working — inactive tabpanels are only `hidden`.
 */

export const RIBBON_TAB_IDS = [
  'home',
  'insert',
  'format',
  'speech',
  'view',
  'tools',
] as const;

export type RibbonTabId = (typeof RIBBON_TAB_IDS)[number];

export const RIBBON_TAB_LABELS: Record<RibbonTabId, string> = {
  home: 'Home',
  insert: 'Insert',
  format: 'Format',
  speech: 'Debate',
  view: 'View',
  tools: 'Tools',
};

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
  } catch {
    /* ignore */
  }
  return 'home';
}

/**
 * Wire the tablist. Safe to call once the ribbon markup is in the document.
 * Returns an unsubscriber for tests / hot reload.
 */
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

  return () => {
    tablist.removeEventListener('click', onClick);
    tablist.removeEventListener('keydown', onKeyDown);
  };
}
