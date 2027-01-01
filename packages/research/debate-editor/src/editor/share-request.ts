/**
 * Cross-layer request for the host-managed share dialog. The engine's
 * ribbon "Share" button dispatches this; React hosts listen for it and open
 * their own share UI (the app's ShareWithContacts dialog).
 */
export const SHARE_REQUEST_EVENT = 'dec-share-requested';

export function requestShare(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(SHARE_REQUEST_EVENT));
}
