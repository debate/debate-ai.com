/**
 * @fileoverview Polls one 1:1 conversation and exposes send / mark-read.
 *
 * Every load is tagged with the generation it started in; switching peer or
 * turning the thread off bumps the generation, so a load that answers late
 * can't put the previous peer's messages (or a closed window's) back. A full
 * load replaces the list but keeps messages newer than its snapshot — a send
 * or poll that landed while it was in flight — since polls only ask for ids
 * after the newest one held and would never fetch those again. Mark-read runs
 * one request at a time and a failure is retried on the next change instead
 * of surfacing as an unhandled rejection.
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
  const generationRef = useRef(0);
  const markingReadRef = useRef(false);

  const mergeMessages = useCallback((incoming: DirectMessageEntry[], replace: boolean) => {
    setMessages((prev) => {
      if (replace) return replaceKeepingNewer(prev, incoming);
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
      const generation = generationRef.current;
      if (!incremental) setLoading(true);
      const afterId = incremental && lastIdRef.current > 0 ? lastIdRef.current : undefined;
      const page = await fetchDirectMessages(peerId, { afterId });
      if (generation !== generationRef.current) return;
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
    generationRef.current += 1;
    markingReadRef.current = false;
    lastIdRef.current = 0;
    setMessages([]);
    setPeer(null);
    setOnline(false);
    setError(null);
    setLoading(false);
    if (!enabled || !peerId) return;
    void load(false);
    const interval = setInterval(() => {
      if (typeof document === "undefined" || document.visibilityState === "visible") void load(true);
    }, POLL_INTERVAL_MS);
    return () => {
      generationRef.current += 1;
      clearInterval(interval);
    };
  }, [enabled, peerId, load]);

  useEffect(() => {
    if (!enabled || !peerId || !meId || messages.length === 0 || markingReadRef.current) return;
    const isUnreadFromPeer = (m: DirectMessageEntry) => m.senderId === peerId && m.recipientId === meId && !m.readAt;
    const unreadIds = new Set(messages.filter(isUnreadFromPeer).map((m) => m.id));
    if (unreadIds.size === 0) return;
    const generation = generationRef.current;
    markingReadRef.current = true;
    markDirectMessagesRead(peerId)
      .then(() => {
        if (generation !== generationRef.current) return;
        // Only the messages this request covered; one that arrived meanwhile
        // stays unread and triggers the next request.
        const readAt = new Date().toISOString();
        setMessages((prev) => prev.map((m) => (unreadIds.has(m.id) && !m.readAt ? { ...m, readAt } : m)));
      })
      .catch(() => {
        // Best-effort: the messages stay unread here and on the server, and
        // the next poll that changes the list tries again.
      })
      .finally(() => {
        if (generation === generationRef.current) markingReadRef.current = false;
      });
  }, [enabled, peerId, meId, messages]);

  const send = useCallback(
    async (body: string) => {
      if (!peerId) return;
      setSending(true);
      const generation = generationRef.current;
      try {
        const message = await sendDirectMessage(peerId, body);
        if (generation !== generationRef.current) return;
        mergeMessages([message], false);
        setError(null);
      } catch (err) {
        if (generation === generationRef.current) {
          setError(err instanceof Error ? err.message : "Could not send that message.");
        }
        throw err;
      } finally {
        setSending(false);
      }
    },
    [peerId, mergeMessages],
  );

  return { peer, online, messages, loading, sending, error, refresh, send };
}

/**
 * A full load's snapshot, plus any message already held that is newer than
 * the snapshot's newest one (sent or polled while the load was in flight).
 */
function replaceKeepingNewer(prev: DirectMessageEntry[], incoming: DirectMessageEntry[]): DirectMessageEntry[] {
  const newest = incoming.reduce((max, m) => Math.max(max, m.id), 0);
  const newer = prev.filter((m) => m.id > newest);
  if (newer.length === 0) return incoming;
  return [...incoming, ...newer].sort((a, b) => a.id - b.id);
}
