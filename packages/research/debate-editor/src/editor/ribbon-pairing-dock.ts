/**
 * Docks the engine's Send / Receive pills into the ribbon toolbar
 * (`#ribbon-pairing-dock`) instead of leaving them in the bottom-left
 * `.pmd-pill-tray` (or the former menu-bar end).
 *
 * The engine mounts the pills in a body-level tray during boot and may
 * re-parent the Receive pill when the home screen closes — so this watches
 * `<body>` until the tray exists, then the tray's children, reclaiming the
 * pills on every change. On uninstall the pills go back to the tray.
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

  uninstall = () => {
    bodyObserver.disconnect();
    trayObserver.disconnect();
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