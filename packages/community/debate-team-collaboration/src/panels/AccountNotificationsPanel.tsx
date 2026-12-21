/**
 * @fileoverview Account-linked notifications panel — the "real" (server-
 * backed, cross-account) counterpart to `PrepNoteNotificationsPanel`'s
 * localStorage/free-form-recipient-id feed. Renders via
 * `hooks/useAccountNotifications.ts`, so it shares its polling behavior
 * instead of loading independently.
 *
 * It never toasts: the app shell's dock already runs the toasting copy of the
 * hook on every page, this one included, so a second toasting copy here
 * showed each notification that arrived while the page was open twice.
 *
 * A failed "Mark read" / "Mark all read" (the write helpers throw the
 * server's error) is shown above the list instead of escaping the click
 * handler as an unhandled rejection.
 *
 * @module panels/AccountNotificationsPanel
 */

"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { Badge } from "@debate-ai/round/src/ui/primitives/badge";
import { Button } from "@debate-ai/round/src/ui/primitives/button";
import { EmptyState, PanelShell } from "@debate-ai/round/src/ui/panels/panel-shell";
import { useAccountNotifications } from "../hooks/useAccountNotifications";

/** Renders the current user's account notifications (round invites, etc.), newest first, with per-item and mark-all-read actions. */
export function AccountNotificationsPanel() {
  const { notifications, unreadCount, loading, markRead, markAllRead } = useAccountNotifications(true, {
    toastOnArrival: false,
  });
  const [actionError, setActionError] = useState<string | null>(null);

  const run = useCallback((action: () => Promise<void>) => {
    setActionError(null);
    action().catch((error: unknown) => {
      setActionError(error instanceof Error && error.message ? error.message : "Something went wrong. Try again.");
    });
  }, []);

  return (
    <PanelShell
      title="Notifications"
      description="Invites and updates addressed to your account."
      actions={
        <div className="flex items-center gap-2">
          <Badge variant={unreadCount > 0 ? "default" : "outline"}>{unreadCount} unread</Badge>
          {unreadCount > 0 && (
            <Button size="sm" variant="outline" onClick={() => run(markAllRead)}>
              Mark all read
            </Button>
          )}
        </div>
      }
    >
      {actionError && (
        <p role="alert" className="mb-2 text-sm text-destructive">
          {actionError}
        </p>
      )}
      {loading && notifications.length === 0 ? (
        <div className="p-6 text-sm text-muted-foreground">Loading notifications…</div>
      ) : notifications.length === 0 ? (
        <EmptyState
          title="No notifications yet."
          message="You'll see one here whenever someone invites you to a round."
        />
      ) : (
        <div className="space-y-2">
          {notifications.map((notification) => {
            const content = (
              <div>
                <p className="text-foreground">{notification.title}</p>
                {notification.body && <p className="text-xs text-muted-foreground">{notification.body}</p>}
              </div>
            )
            return (
              <div
                key={notification.id}
                className="rounded-md border border-border px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-sm"
              >
                {notification.link ? (
                  <Link href={notification.link} className="flex-1 hover:underline" onClick={() => run(() => markRead(notification.id))}>
                    {content}
                  </Link>
                ) : (
                  <div className="flex-1">{content}</div>
                )}
                {notification.readAt ? (
                  <Badge variant="outline">Read</Badge>
                ) : (
                  <Button size="sm" variant="outline" onClick={() => run(() => markRead(notification.id))}>
                    Mark read
                  </Button>
                )}
              </div>
            )
          })}
        </div>
      )}
    </PanelShell>
  );
}
