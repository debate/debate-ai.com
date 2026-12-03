/**
 * @fileoverview Pure helpers for 1:1 direct messages between contacts —
 * body limits and the open-window event the dock listens for.
 *
 * @module lib/direct-messages
 */

import type { ContactUser } from "./contacts";

/** Max characters per message body (after trim). */
export const MAX_DIRECT_MESSAGE_LENGTH = 4_000;

/** How many messages one conversation fetch returns. */
export const DIRECT_MESSAGE_PAGE_SIZE = 50;

/** How many mini chat windows may be open at once. */
export const MAX_OPEN_CHAT_WINDOWS = 4;

/** Custom event name for opening a mini chat with a contact. */
export const OPEN_DIRECT_MESSAGE_EVENT = "debate:open-direct-message";

export interface OpenDirectMessageDetail {
  user: ContactUser;
}

/** Trims and validates a message body; returns null when empty or too long. */
export function normalizeDirectMessageBody(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const body = raw.trim();
  if (!body || body.length > MAX_DIRECT_MESSAGE_LENGTH) return null;
  return body;
}

/** Dispatches a request to open a Facebook-style mini chat with `user`. */
export function openDirectMessage(user: ContactUser): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(OPEN_DIRECT_MESSAGE_EVENT, { detail: { user } satisfies OpenDirectMessageDetail }));
}

/** Subscribe to {@link openDirectMessage} requests. */
export function subscribeToOpenDirectMessage(listener: (user: ContactUser) => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = (event: Event) => {
    const detail = (event as CustomEvent<OpenDirectMessageDetail>).detail;
    if (detail?.user?.id) listener(detail.user);
  };
  window.addEventListener(OPEN_DIRECT_MESSAGE_EVENT, handler);
  return () => window.removeEventListener(OPEN_DIRECT_MESSAGE_EVENT, handler);
}
