/**
 * @fileoverview The "couldn't load" row the contacts, groups and shared-cards
 * lists show in place of their empty state when no load has succeeded yet, so
 * a busy server isn't presented as "you have no contacts".
 *
 * @module panels/LoadFailedNotice
 */

"use client";

import { Button } from "@debate-ai/round/src/ui/primitives/button";

export interface LoadFailedNoticeProps {
  /** What didn't load, as it reads after "Couldn't load": "your contacts". */
  what: string;
  /** A load is in flight, so pressing again would only queue another. */
  retrying: boolean;
  onRetry: () => Promise<void>;
}

export function LoadFailedNotice({ what, retrying, onRetry }: LoadFailedNoticeProps) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border px-3 py-2 text-sm"
    >
      <p>Couldn&apos;t load {what}. The server may be busy.</p>
      <Button type="button" size="sm" variant="outline" disabled={retrying} onClick={() => void onRetry()}>
        {retrying ? "Trying…" : "Try again"}
      </Button>
    </div>
  );
}
