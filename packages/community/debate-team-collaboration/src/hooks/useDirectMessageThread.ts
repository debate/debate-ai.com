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
 * of surfacing as an unhandled rejection. `loadOlder` prepends the page before
 * the oldest message held (one request at a time, same generation rule).
 * An error remembers which request it came from, and only that kind of request
 * clears it: a poll succeeding says nothing about a send that failed.
 *
 * @module hooks/useDirectMessageThread
 */

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ContactUser } from "../lib/contacts";
import { DIRECT_MESSAGE_PAGE_SIZE } from "../lib/direct-messages";
import {
  fetchDirectMessages,
  markDirectMessagesRead,
  sendDirectMessage,
  type DirectMessageEntry,
} from "../state/directMessages";

const POLL_INTERVAL_MS = 4_000;

interface ThreadError {
  source: "load" | "older" | "send";
  message: string;
}

export interface UseDirectMessageThreadResult {
  peer: ContactUser | null;
  online: boolean;
  messages: DirectMessageEntry[];
  loading: boolean;
  sending: boolean;
  error: string | null;
  /** Older messages exist before the oldest one held. */
  hasOlder: boolean;
  /** A `loadOlder` request is in flight. */
  loadingOlder: boolean;
  refresh: () => Promise<void>;
  send: (body: string) => Promise<void>;
  /** Prepends the page before the oldest message held. No-op while one is in flight. */
  loadOlder: () => Promise<void>;
  /** Clears a failed send's error, once the user has moved on from that draft. */
  dismissSendError: () => void;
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
  const [error, setError] = useState<ThreadError | null>(null);
  const [hasOlder, setHasOlder] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const lastIdRef = useRef(0);
  const messagesRef = useRef<DirectMessageEntry[]>([]);
  const loadingOlderRef = useRef(false);
  const generationRef = useRef(0);
  const markingReadRef = useRef(false);

  const clearError = useCallback((source: ThreadError["source"]) => {
    setError((prev) => (prev?.source === source ? null : prev));
  }, []);
  const dismissSendError = useCallback(() => clearError("send"), [clearError]);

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
        if (!incremental) setError({ source: "load", message: "Could not load messages." });
        return;
      }
      clearError("load");
      setPeer(page.peer);
      setOnline(page.online);
      mergeMessages(page.messages, !incremental);
      if (!incremental) setHasOlder(pageHasOlder(page.hasOlder, page.messages.length));
    },
    [peerId, mergeMessages, clearError],
  );

  const refresh = useCallback(() => load(false), [load]);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  const loadOlder = useCallback(async () => {
    if (!peerId || loadingOlderRef.current) return;
    const oldest = messagesRef.current[0]?.id;
    if (oldest == null) return;
    const generation = generationRef.current;
    loadingOlderRef.current = true;
    setLoadingOlder(true);
    try {
      const page = await fetchDirectMessages(peerId, { beforeId: oldest });
      if (generation !== generationRef.current) return;
      if (!page) {
        setError({ source: "older", message: "Could not load older messages." });
        return;
      }
      clearError("older");
      setHasOlder(pageHasOlder(page.hasOlder, page.messages.length));
      mergeMessages(page.messages, false);
    } finally {
      if (generation === generationRef.current) {
        loadingOlderRef.current = false;
        setLoadingOlder(false);
      }
    }
  }, [peerId, mergeMessages, clearError]);

  useEffect(() => {
    generationRef.current += 1;
    markingReadRef.current = false;
    loadingOlderRef.current = false;
    lastIdRef.current = 0;
    messagesRef.current = [];
    setMessages([]);
    setHasOlder(false);
    setLoadingOlder(false);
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
        clearError("send");
      } catch (err) {
        if (generation === generationRef.current) {
          setError({ source: "send", message: err instanceof Error ? err.message : "Could not send that message." });
        }
        throw err;
      } finally {
        setSending(false);
      }
    },
    [peerId, mergeMessages, clearError],
  );

  return {
    peer,
    online,
    messages,
    loading,
    sending,
    error: error?.message ?? null,
    hasOlder,
    loadingOlder,
    refresh,
    send,
    loadOlder,
    dismissSendError,
  };
}

/** The server's `hasOlder`, or (from a server that predates it) "the page was full". */
function pageHasOlder(flag: boolean | undefined, count: number): boolean {
  return typeof flag === "boolean" ? flag : count >= DIRECT_MESSAGE_PAGE_SIZE;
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
