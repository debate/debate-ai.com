type Listener = () => void;
const listeners = new Set<Listener>();

/** Subscribe to opens of the referral (“Give $10, Get $10”) dialog. */
export function subscribeToReferralDialog(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Open the referral dialog from Settings or the sidebar account menu. */
export function openReferralDialog(): void {
  for (const listener of listeners) listener();
}
