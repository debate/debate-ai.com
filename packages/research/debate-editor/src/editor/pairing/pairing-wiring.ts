/**
 * Pairing wiring — boot glue for cross-machine card sharing.
 *
 *   - Mounts the Send + Receive pills into the pill tray.
 *   - Mints this machine's own code the first time sharing is enabled.
 *   - Pushes the current pairing config to the main process (which runs
 *     the poller + holds the token) on boot and on every settings change.
 *   - Surfaces a toast when a partner is on a different app version.
 *
 * Desktop v1: everything routes through the Electron host. On the web
 * edition (no `getElectronHost()`) this is inert — the pills render but
 * there is no poller/sender yet (deferred).
 */

import type { EditorView } from 'prosemirror-view';
import { getElectronHost } from '../host/index.js';
import { collabEnabled } from '../collab/collab-gate.js';
import { isLiteBuild } from '../lite.js';
import { settings } from '../settings.js';
import { appVersion, CARD_COMPAT_MIN_VERSION } from '../install-info.js';
import { showToast } from '../toast.js';
import { postNotice } from '../status-notices.js';
import { inboxStore } from './inbox-store.js';
import { pairingMirrorEndedText } from './mirror-text.js';
import { SendPillController } from './send-pill-ui.js';
import { ReceivePillController } from './receive-pill-ui.js';

/** Build + mount the Send and Receive pills into the tray (after the
 *  dropzone, so they sit to its right). */
export function mountPairingPills(
  tray: HTMLElement,
  getFocusedView: () => EditorView | null,
): { receivePillEl: HTMLElement | null } {
  new SendPillController().mount({ parent: tray });
  const receive = new ReceivePillController();
  receive.mount({ parent: tray, getFocusedView });
  // Returned so the shell can re-parent the receive pill into the home
  // screen's dock while home is up (invites must be joinable with no
  // doc open); the send pill and dropzone stay tray-only — they act on
  // the doc home covers.
  return { receivePillEl: receive.rootEl() };
}

/** Push the current settings to the main-process poller/sender. The main
 *  process owns this machine's keypair and returns its public code, which we
 *  mirror into settings for display + sharing. */
function applyConfig(): void {
  const cfg = {
    enabled: settings.get('pairingEnabled'),
    displayName: settings.get('pairingDisplayName'),
    schemaVersion: appVersion,
    minReceiverVersion: CARD_COMPAT_MIN_VERSION,
    pollSeconds: settings.get('pairingPollSeconds'),
    relayUrl: settings.get('pairingRelayUrl'),
    relayToken: settings.get('pairingRelayToken'),
  };
  const mirrorOwnCode = ({ ownCode }: { ownCode: string }): void => {
    // Setting it re-fires the subscriber, but the value is now unchanged so
    // configure is a no-op next time — no loop.
    if (ownCode && settings.get('pairingOwnCode') !== ownCode) {
      settings.set('pairingOwnCode', ownCode);
    }
  };
  const electron = getElectronHost();
  if (electron?.pairingConfigure) {
    void electron.pairingConfigure(cfg).then(mirrorOwnCode);
    return;
  }
  // Web (Phase 4): the renderer mailbox is the poller/sender, gated on
  // the collab gate so plain web visits stay inert as before.
  if (!electron && collabEnabled()) {
    void (async () => {
      // Card sharing starts as soon as collaboration is on. Wait for the
      // signed-in account check so the mailbox does not poll with an empty
      // bearer while GET /account is still in flight.
      if (cfg.enabled) {
        const { ensureAccountCredentials } = await import('../collab/account-sync.js');
        await ensureAccountCredentials();
      }
      const m = await import('./web-mailbox.js');
      await m.webPairingConfigure(cfg).then(mirrorOwnCode);
    })().catch(() => {});
  }
}

/** Mint a fresh keypair in main and mirror the new code into settings.
 *  Invalidates the old code for partners (they must re-add the new one). */
export async function regenerateOwnCode(): Promise<void> {
  const electron = getElectronHost();
  if (electron?.pairingRegenerateKey) {
    const { ownCode } = await electron.pairingRegenerateKey();
    if (ownCode) settings.set('pairingOwnCode', ownCode);
    return;
  }
  if (!electron && collabEnabled()) {
    const m = await import('./web-mailbox.js');
    const { ownCode } = await m.webPairingRegenerateKey();
    if (ownCode) settings.set('pairingOwnCode', ownCode);
  }
}

let lastMismatchToast = 0;

/** Relay 401/403: refresh the signed-in account and retry. Never surface
 *  the old "relay rejected your credentials" notice — a signed-in user
 *  should not have to paste a token, and a signed-out user already sees
 *  the receive-needs-sign-in warning. */
export function recoverRelayCredentials(): void {
  void import('../collab/account-sync.js')
    .then((sync) => sync.refreshAccountSync())
    .catch(() => {});
}

/** Wire config sync + incoming-event handling. Idempotent-ish; call once
 *  at boot. */
export function initPairingWiring(): void {
  // Lite: card sharing does not exist — no inbox, no config pushes,
  // no relay wiring (also avoids invoking IPC handlers the Lite main
  // process deliberately never registers).
  if (isLiteBuild()) return;
  void inboxStore.init();

  const electron = getElectronHost();
  if (electron?.onPairingVersionMismatch) {
    electron.onPairingVersionMismatch((info) => {
      // Throttle so a backlog of incompatible cards doesn't spam toasts.
      const now = Date.now();
      if (now - lastMismatchToast < 8000) return;
      lastMismatchToast = now;
      const need = info.requiredVersion
        ? ` (${info.requiredVersion} or newer)`
        : '';
      showToast(
        `A shared card needs a newer CardMirror version${need} — ` +
          `update to receive it.`,
      );
    });
  }

  // Blog-account entitlement (dormant unless main enables the flow):
  // keep the settings mirror current and surface evictions — a user
  // whose seat was taken should learn it from a toast, not from cards
  // silently failing later.
  if (electron?.onPairingEntitlementChanged) {
    electron.onPairingEntitlementChanged((st) => {
      const mirror = st.connected ? st.expiresAt : 0;
      if (settings.get('pairingConnectedUntil') !== mirror) {
        settings.set('pairingConnectedUntil', mirror);
      }
      if (st.evicted) {
        showToast(
          'This machine was unlinked from your account. Sign in again ' +
            'to keep using collaboration features here.',
        );
      }
    });
  }

  // Inbox mirroring with the member's other machine: say so when a link
  // comes up or ends (it can end from the other machine, or from the
  // account), and keep the settings mirror current.
  if (electron?.pairingMirrorAvailable()) {
    const noteMirror = (st: { state: string; partnerLabel: string; partnerCode: string } | null | undefined): void => {
      if (!st) return;
      const partner = st.state === 'active' ? st.partnerLabel || st.partnerCode : '';
      if (settings.get('pairingMirrorPartner') !== partner) settings.set('pairingMirrorPartner', partner);
    };
    // (Rejects where main registers no pairing handlers at all.)
    void electron.pairingMirrorStatus().then(noteMirror, () => {});
    electron.onPairingMirrorChanged(({ status, event }) => {
      noteMirror(status);
      if (event?.type === 'linked') {
        showToast(`Now mirroring your inbox with ${event.partnerLabel || 'your other machine'}`);
      } else if (event?.type === 'ended' && event.reason !== 'user') {
        showToast(pairingMirrorEndedText(event.reason));
      }
    });
  }

  // Relay rejected our credentials (401): a wrong self-host token today,
  // or a missing subscription once gating enforces. Same two-path
  // framing as the co-editing session-start message — plus the beta
  // context, since the ungated official relay shouldn't 401 at all
  // (a wrong custom-relay token or a stale build is the likely cause).
  if (electron?.onPairingUnauthorized) {
    electron.onPairingUnauthorized(() => {
      recoverRelayCredentials();
    });
  }

  // Web mismatch/decline surfaces mirror the desktop handlers above.
  if (!electron && collabEnabled()) {
    void import('./web-mailbox.js').then((m) => {
      m.onWebPairingVersionMismatch((info) => {
        const now = Date.now();
        if (now - lastMismatchToast < 8000) return;
        lastMismatchToast = now;
        const need = info.requiredVersion ? ` (${info.requiredVersion} or newer)` : '';
        showToast(
          `A shared card needs a newer CardMirror version${need} — update to receive it.`,
        );
      });
      m.onWebPairingAccountRequired(() => {
        // Once per browser, not on every editor open — it fired each time
        // CardMirror mounted, and the advice never changes.
        if (accountRequiredNoticeSeen()) return;
        postNotice({
          severity: 'warning',
          title: 'Receiving cards needs you signed in',
          body:
            'Card sharing is turned on, but you are not signed in — cards ' +
            'sent to you wait on the server until you sign in, and expire ' +
            'after a week. Sign in to receive them.',
          key: 'pairing-account-required',
        });
      });
      m.onWebPairingUnauthorized(() => {
        recoverRelayCredentials();
      });
    });
  }

  applyConfig();
  settings.subscribe(() => applyConfig());
}

const ACCOUNT_REQUIRED_SEEN_KEY = 'cardmirror.pairingAccountRequiredSeen';

/** True when the "receiving cards needs your account" notice was already
 *  shown in this browser; marks it seen otherwise. Storage failures
 *  (private mode) fall back to showing it. */
function accountRequiredNoticeSeen(): boolean {
  try {
    if (localStorage.getItem(ACCOUNT_REQUIRED_SEEN_KEY)) return true;
    localStorage.setItem(ACCOUNT_REQUIRED_SEEN_KEY, '1');
  } catch {
    /* storage unavailable — show the notice */
  }
  return false;
}
