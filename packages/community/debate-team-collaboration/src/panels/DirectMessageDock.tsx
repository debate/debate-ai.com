/**
 * @fileoverview Facebook-style mini chat windows for 1:1 DMs with contacts.
 * Mount once in the app shell; open a window via `openDirectMessage(user)`
 * (wired from the contacts list Message button).
 *
 * @module panels/DirectMessageDock
 */

"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { Minus, X } from "lucide-react";
import { Button } from "@debate-ai/round/src/ui/primitives/button";
import { Input } from "@debate-ai/round/src/ui/primitives/input";
import type { ContactUser } from "../lib/contacts";
import {
  MAX_DIRECT_MESSAGE_LENGTH,
  MAX_OPEN_CHAT_WINDOWS,
  subscribeToOpenDirectMessage,
} from "../lib/direct-messages";
import { useDirectMessageThread } from "../hooks/useDirectMessageThread";
import { ContactAvatar } from "./ContactsPanel";

export interface DirectMessageDockProps {
  /** Pass false when signed out — closes windows and ignores open events. */
  enabled?: boolean;
  /** The signed-in user's id (for left/right bubble alignment). */
  meId?: string | null;
}

/** Layout effect in the browser (no flash before the scroll is fixed), plain effect on the server. */
const useBrowserLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

interface ChatWindowState {
  user: ContactUser;
  minimized: boolean;
}

function ChatWindow({
  user,
  minimized,
  meId,
  enabled,
  onMinimize,
  onClose,
}: {
  user: ContactUser;
  minimized: boolean;
  meId: string | null;
  enabled: boolean;
  onMinimize: () => void;
  onClose: () => void;
}) {
  const thread = useDirectMessageThread(user.id, enabled && !minimized, meId);
  const [draft, setDraft] = useState("");
  const scrollerRef = useRef<HTMLDivElement>(null);
  /** The oldest message id and the content height at the last scroll fix. */
  const scrollAnchorRef = useRef<{ oldestId: number | null; height: number }>({ oldestId: null, height: 0 });
  const display = thread.peer ?? user;
  const online = thread.online;

  useBrowserLayoutEffect(() => {
    const el = scrollerRef.current;
    if (!el || minimized) {
      scrollAnchorRef.current = { oldestId: null, height: 0 };
      return;
    }
    const oldestId = thread.messages[0]?.id ?? null;
    const prev = scrollAnchorRef.current;
    if (prev.oldestId != null && oldestId != null && oldestId < prev.oldestId) {
      // Older messages were prepended: keep the message the reader was on in place.
      el.scrollTop += el.scrollHeight - prev.height;
    } else {
      el.scrollTop = el.scrollHeight;
    }
    scrollAnchorRef.current = { oldestId, height: el.scrollHeight };
  }, [thread.messages, minimized]);

  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    const body = draft.trim();
    if (!body || thread.sending) return;
    setDraft("");
    try {
      await thread.send(body);
    } catch {
      setDraft(body);
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void submit();
    }
  };

  return (
    <div
      className="flex w-[320px] flex-col overflow-hidden rounded-t-lg border border-border bg-background shadow-lg"
      data-testid="direct-message-window"
      data-peer-id={user.id}
    >
      <div className="flex items-center gap-2 border-b border-border bg-muted/40 px-2 py-1.5">
        <button
          type="button"
          className="flex min-w-0 flex-1 items-center gap-2 text-left"
          onClick={onMinimize}
          aria-label={minimized ? `Expand chat with ${display.name || display.email}` : `Minimize chat with ${display.name || display.email}`}
        >
          <ContactAvatar user={display} online={online} />
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-foreground">{display.name || display.email}</p>
            <p className="truncate text-[11px] text-muted-foreground">{online ? "Active now" : "Away"}</p>
          </div>
        </button>
        <Button type="button" size="sm" variant="ghost" className="h-7 w-7 p-0" onClick={onMinimize} aria-label="Minimize">
          <Minus className="h-3.5 w-3.5" />
        </Button>
        <Button type="button" size="sm" variant="ghost" className="h-7 w-7 p-0" onClick={onClose} aria-label="Close chat">
          <X className="h-3.5 w-3.5" />
        </Button>
      </div>

      {!minimized && (
        <>
          <div ref={scrollerRef} className="flex h-[280px] flex-col gap-1.5 overflow-y-auto px-2.5 py-2">
            {thread.hasOlder && thread.messages.length > 0 && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-7 shrink-0 self-center text-xs text-muted-foreground"
                onClick={() => void thread.loadOlder()}
                disabled={thread.loadingOlder}
              >
                {thread.loadingOlder ? "Loading older…" : "Load older messages"}
              </Button>
            )}
            {thread.loading && thread.messages.length === 0 ? (
              <p className="text-xs text-muted-foreground">Loading…</p>
            ) : thread.messages.length === 0 ? (
              <p className="text-xs text-muted-foreground">Say hello — messages stay between you two.</p>
            ) : (
              thread.messages.map((msg) => {
                const mine = meId != null && msg.senderId === meId;
                return (
                  <div key={msg.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                    <div
                      className={`max-w-[85%] rounded-2xl px-2.5 py-1.5 text-sm leading-snug ${
                        mine ? "bg-primary text-primary-foreground" : "bg-muted text-foreground"
                      }`}
                    >
                      <p className="whitespace-pre-wrap break-words">{msg.body}</p>
                    </div>
                  </div>
                );
              })
            )}
            {thread.error && <p className="text-xs text-destructive">{thread.error}</p>}
          </div>
          <form onSubmit={(e) => void submit(e)} className="flex items-center gap-1 border-t border-border p-1.5">
            <Input
              value={draft}
              onChange={(e) => setDraft(e.target.value.slice(0, MAX_DIRECT_MESSAGE_LENGTH))}
              onKeyDown={onKeyDown}
              placeholder="Aa"
              aria-label={`Message ${display.name || display.email}`}
              className="h-8 text-sm"
              maxLength={MAX_DIRECT_MESSAGE_LENGTH}
              disabled={!enabled}
            />
            <Button type="submit" size="sm" disabled={!draft.trim() || thread.sending || !enabled}>
              Send
            </Button>
          </form>
        </>
      )}
    </div>
  );
}

/**
 * Dock of mini chat windows fixed to the bottom-right. Opens from
 * `openDirectMessage` in `lib/direct-messages`; capped at
 * {@link MAX_OPEN_CHAT_WINDOWS}.
 */
export function DirectMessageDock({ enabled = true, meId = null }: DirectMessageDockProps) {
  const [windows, setWindows] = useState<ChatWindowState[]>([]);

  const open = useCallback((user: ContactUser) => {
    setWindows((prev) => {
      const existing = prev.find((w) => w.user.id === user.id);
      if (existing) {
        return prev.map((w) => (w.user.id === user.id ? { ...w, user, minimized: false } : w));
      }
      const next = [...prev, { user, minimized: false }];
      if (next.length <= MAX_OPEN_CHAT_WINDOWS) return next;
      return next.slice(next.length - MAX_OPEN_CHAT_WINDOWS);
    });
  }, []);

  useEffect(() => {
    if (!enabled) {
      setWindows([]);
      return;
    }
    return subscribeToOpenDirectMessage(open);
  }, [enabled, open]);

  const ordered = useMemo(() => windows, [windows]);

  if (!enabled || ordered.length === 0) return null;

  return (
    <div
      className="pointer-events-none fixed bottom-[calc(88px+env(safe-area-inset-bottom))] right-2 z-[60] flex items-end gap-2 md:bottom-0 md:right-4"
      data-testid="direct-message-dock"
      aria-live="polite"
    >
      {ordered.map((win) => (
        <div key={win.user.id} className="pointer-events-auto">
          <ChatWindow
            user={win.user}
            minimized={win.minimized}
            meId={meId}
            enabled={enabled}
            onMinimize={() =>
              setWindows((prev) =>
                prev.map((w) => (w.user.id === win.user.id ? { ...w, minimized: !w.minimized } : w)),
              )
            }
            onClose={() => setWindows((prev) => prev.filter((w) => w.user.id !== win.user.id))}
          />
        </div>
      ))}
    </div>
  );
}
