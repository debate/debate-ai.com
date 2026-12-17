/**
 * @fileoverview Polls one 1:1 conversation and exposes send / mark-read.
 *
 * @module hooks/useDirectMessageThread
 */

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ContactUser } from "../lib/contacts";
import {
  fetchDirectMessages,
  markDirectMessagesRead,
  sendDirectMessage,
  type DirectMessageEntry,
} from "../state/directMessages";

const POLL_INTERVAL_MS = 4_000;

export interface UseDirectMessageThreadResult {
  peer: ContactUser | null;
  online: boolean;
  messages: DirectMessageEntry[];
  loading: boolean;
  sending: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  send: (body: string) => Promise<void>;
}

/** Polls `/api/contacts/messages?with=` while `enabled` and the peer id is set. */
export function useDirectMessageThread(
  peerId: string | null,
  enabled: boolean,
  meId: string | null,
): UseDirectMessageThreadResult {
  const [peer, setPeer] = useState<ContactUser | null>(null);
  const [online, setOnline] = useState(false);
  const [messages, setMessages] = useState<DirectMessageEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lastIdRef = useRef(0);

  const mergeMessages = useCallback((incoming: DirectMessageEntry[], replace: boolean) => {
    setMessages((prev) => {
      if (replace) return incoming;
      if (incoming.length === 0) return prev;
      const seen = new Set(prev.map((m) => m.id));
      const next = [...prev];
      for (const msg of incoming) {
        if (!seen.has(msg.id)) next.push(msg);
      }
      next.sort((a, b) => a.id - b.id);
      return next;
    });
    for (const msg of incoming) {
      if (msg.id > lastIdRef.current) lastIdRef.current = msg.id;
    }
  }, []);

  const load = useCallback(
    async (incremental: boolean) => {
      if (!peerId) return;
      if (!incremental) setLoading(true);
      const afterId = incremental && lastIdRef.current > 0 ? lastIdRef.current : undefined;
      const page = await fetchDirectMessages(peerId, { afterId });
      setLoading(false);
      if (!page) {
        if (!incremental) setError("Could not load messages.");
        return;
      }
      setError(null);
      setPeer(page.peer);
      setOnline(page.online);
      mergeMessages(page.messages, !incremental);
    },
    [peerId, mergeMessages],
  );

  const refresh = useCallback(() => load(false), [load]);

  useEffect(() => {
    lastIdRef.current = 0;
    setMessages([]);
    setPeer(null);
    setOnline(false);
    setError(null);
    if (!enabled || !peerId) return;
    void load(false);
    const interval = setInterval(() => {
      if (typeof document === "undefined" || document.visibilityState === "visible") void load(true);
    }, POLL_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [enabled, peerId, load]);

  useEffect(() => {
    if (!enabled || !peerId || !meId || messages.length === 0) return;
    const hasUnread = messages.some((m) => m.senderId === peerId && m.recipientId === meId && !m.readAt);
    if (!hasUnread) return;
    void markDirectMessagesRead(peerId).then(() => {
      setMessages((prev) =>
        prev.map((m) =>
          m.senderId === peerId && m.recipientId === meId && !m.readAt
            ? { ...m, readAt: new Date().toISOString() }
            : m,
        ),
      );
    });
  }, [enabled, peerId, meId, messages]);

  const send = useCallback(
    async (body: string) => {
      if (!peerId) return;
      setSending(true);
      try {
        const message = await sendDirectMessage(peerId, body);
        mergeMessages([message], false);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not send that message.");
        throw err;
      } finally {
        setSending(false);
      }
    },
    [peerId, mergeMessages],
  );

  return { peer, online, messages, loading, sending, error, refresh, send };
}
