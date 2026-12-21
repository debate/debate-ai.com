/**
 * @fileoverview Network calls for 1:1 direct messages
 * (`/api/contacts/messages`) — what the mini chat windows poll and post.
 *
 * @module state/directMessages
 */

import type { ContactUser } from "../lib/contacts";

export interface DirectMessageEntry {
  id: number;
  senderId: string;
  recipientId: string;
  body: string;
  createdAt: string;
  readAt: string | null;
}

export interface DirectMessageThread {
  peer: ContactUser;
  online: boolean;
  messages: DirectMessageEntry[];
  /**
   * On the newest page and `before` pages: whether older messages exist.
   * Absent on an `after` (catch-up) page.
   */
  hasOlder?: boolean;
}

async function readErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const payload = (await res.json()) as { error?: string };
    return payload?.error ?? fallback;
  } catch {
    return fallback;
  }
}

/**
 * Loads one page of the conversation with `peerId`: the newest page by
 * default, the page after `afterId` (a poll), or the newest page before
 * `beforeId` (older history). `null` when signed out or on failure.
 */
export async function fetchDirectMessages(
  peerId: string,
  options: { afterId?: number; beforeId?: number; endpoint?: string } = {},
): Promise<DirectMessageThread | null> {
  const endpoint = options.endpoint ?? "/api/contacts/messages";
  const params = new URLSearchParams({ with: peerId });
  if (options.afterId != null) params.set("after", String(options.afterId));
  else if (options.beforeId != null) params.set("before", String(options.beforeId));
  try {
    const res = await fetch(`${endpoint}?${params}`);
    if (!res.ok) return null;
    return (await res.json()) as DirectMessageThread;
  } catch (error) {
    console.error("Unable to load messages:", error);
    return null;
  }
}

/** Sends a message to an accepted contact / org teammate. Throws on failure. */
export async function sendDirectMessage(
  peerId: string,
  body: string,
  endpoint = "/api/contacts/messages",
): Promise<DirectMessageEntry> {
  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ peerId, body }),
  });
  if (!res.ok) throw new Error(await readErrorMessage(res, "Could not send that message."));
  const payload = (await res.json()) as { message: DirectMessageEntry };
  return payload.message;
}

/** Marks every unread message from `peerId` as read. */
export async function markDirectMessagesRead(
  peerId: string,
  endpoint = "/api/contacts/messages",
): Promise<void> {
  const res = await fetch(endpoint, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ peerId, action: "read" }),
  });
  if (!res.ok) throw new Error(await readErrorMessage(res, "Could not mark messages read."));
}
