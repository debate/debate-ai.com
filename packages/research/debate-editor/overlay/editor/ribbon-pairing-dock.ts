/**
 * Docks the engine's Send / Receive pills into `#ribbon-pairing-dock` on
 * the ribbon tab bar, just under the Tools menu, instead of leaving them
 * in the bottom-left `.pmd-pill-tray` (or the former ribbon-strip end).
 *
 * The engine mounts the pills in a body-level tray during boot and may
 * re-parent the Receive pill when the home screen closes — so this watches
 * `<body>` until the tray exists, then the tray's children, reclaiming the
 * pills on every change. Placement under Tools is measured from the menu
 * trigger (`[data-editor-menu="Tools"]`) and recomputed on resize, menu-bar
 * scroll, and when the Tools item appears. On uninstall the pills go back
 * to the tray.
 */

import {
  registerRibbonTooltip,
  unregisterRibbonTooltip,
} from './ribbon-tooltips.js';

const PAIRING_PILL_SELECTORS = ['.pmd-send-pill', '.pmd-receive-pill'] as const;

const PILL_TIP: Record<(typeof PAIRING_PILL_SELECTORS)[number], { label: string; description: string }> = {
  '.pmd-send-pill': {
    label: 'Send',
    description: 'Drag a card here to send it to a paired teammate.',
  },
  '.pmd-receive-pill': {
    label: 'Receive',
    description: 'Open cards other people sent you and insert them into the document.',
  },
};

let uninstall: (() => void) | null = null;

/** Left margin that parks `dock` under the Tools trigger, clamped so the
 *  pair stays inside the tab bar. Measures with margin cleared so the
 *  result is the offset from the dock's in-flow left edge. `null` when
 *  layout is not measurable yet — callers fall back to `margin-left: auto`. */
export function pairingDockMarginUnderTools(
  dock: HTMLElement,
  tools: HTMLElement,
  tabbar: HTMLElement,
): number | null {
  const previous = dock.style.marginLeft;
  dock.style.marginLeft = '0px';
  const toolsRect = tools.getBoundingClientRect();
  const dockRect = dock.getBoundingClientRect();
  const barRect = tabbar.getBoundingClientRect();
  dock.style.marginLeft = previous;
  if (toolsRect.width === 0 || dockRect.width === 0 || barRect.width === 0) return null;
  const desiredLeft = toolsRect.left + toolsRect.width / 2 - dockRect.width / 2;
  const minLeft = barRect.left;
  const maxLeft = barRect.right - dockRect.width;
  const clampedLeft = Math.min(Math.max(desiredLeft, minLeft), Math.max(minLeft, maxLeft));
  return Math.max(0, clampedLeft - dockRect.left);
}

function findToolsTrigger(doc: Document): HTMLElement | null {
  return doc.querySelector<HTMLElement>('.dec-menubar [data-editor-menu="Tools"]');
}

/** Idempotent. Call once the ribbon markup is in the document (after
 *  `initRibbonTabs` / engine import). Returns an uninstall for tests. */
export function installRibbonPairingDock(doc: Document = document): () => void {
  uninstall?.();
  const dock = doc.getElementById('ribbon-pairing-dock');
  if (!dock || typeof MutationObserver === 'undefined') {
    uninstall = null;
    return () => {};
  }

  let tray: HTMLElement | null = null;
  const claimedTips = new WeakSet<HTMLElement>();

  const registerTips = (): void => {
    for (const selector of PAIRING_PILL_SELECTORS) {
      const pill = dock.querySelector<HTMLElement>(`:scope > ${selector}`);
      if (!pill) continue;
      const bar = pill.querySelector<HTMLElement>(':scope > .pmd-pill-bar');
      if (!bar || claimedTips.has(bar)) continue;
      const tip = PILL_TIP[selector];
      registerRibbonTooltip({
        el: bar,
        label: tip.label,
        description: tip.description,
      });
      claimedTips.add(bar);
    }
  };

  const alignUnderTools = (): void => {
    const tabbar = dock.parentElement;
    const tools = findToolsTrigger(doc);
    if (!tabbar || !tools) {
      dock.style.marginLeft = '';
      return;
    }
    const margin = pairingDockMarginUnderTools(dock, tools, tabbar);
    dock.style.marginLeft = margin == null ? '' : `${margin}px`;
  };

  const claim = (): void => {
    if (!tray) return;
    for (const [i, selector] of PAIRING_PILL_SELECTORS.entries()) {
      const pill = tray.querySelector<HTMLElement>(`:scope > ${selector}`);
      if (!pill) continue;
      const next = PAIRING_PILL_SELECTORS.slice(i + 1)
        .map((s) => dock.querySelector(`:scope > ${s}`))
        .find((el) => el !== null);
      dock.insertBefore(pill, next ?? null);
    }
    registerTips();
    alignUnderTools();
  };

  const trayObserver = new MutationObserver(claim);
  const findTray = (): boolean => {
    tray = doc.querySelector<HTMLElement>('body > .pmd-pill-tray');
    if (!tray) return false;
    trayObserver.observe(tray, { childList: true });
    claim();
    return true;
  };

  const bodyObserver = new MutationObserver(() => {
    if (findTray()) bodyObserver.disconnect();
  });
  if (!findTray()) bodyObserver.observe(doc.body, { childList: true });

  const menuObserver = new MutationObserver(alignUnderTools);
  const menubar = doc.querySelector('.dec-menubar');
  if (menubar) menuObserver.observe(menubar, { childList: true, subtree: true });
  else {
    menuObserver.observe(doc.body, { childList: true, subtree: true });
  }

  const onRelayout = (): void => {
    alignUnderTools();
  };
  const view = doc.defaultView;
  view?.addEventListener('resize', onRelayout);
  const menuScroller = menubar?.querySelector<HTMLElement>('[aria-label="Editor commands"]') ?? menubar;
  menuScroller?.addEventListener('scroll', onRelayout, { passive: true });

  const resizeObserver =
    typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(onRelayout);
  resizeObserver?.observe(dock);
  if (dock.parentElement) resizeObserver?.observe(dock.parentElement);
  if (menubar instanceof HTMLElement) resizeObserver?.observe(menubar);

  alignUnderTools();

  uninstall = () => {
    bodyObserver.disconnect();
    trayObserver.disconnect();
    menuObserver.disconnect();
    resizeObserver?.disconnect();
    view?.removeEventListener('resize', onRelayout);
    menuScroller?.removeEventListener('scroll', onRelayout);
    dock.style.marginLeft = '';
    for (const selector of PAIRING_PILL_SELECTORS) {
      const pill = dock.querySelector<HTMLElement>(`:scope > ${selector}`);
      if (!pill) continue;
      const bar = pill.querySelector<HTMLElement>(':scope > .pmd-pill-bar');
      if (bar) unregisterRibbonTooltip(bar);
      if (tray) tray.appendChild(pill);
    }
    uninstall = null;
  };
  return uninstall;
}
