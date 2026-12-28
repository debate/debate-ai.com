"use client";

/**
 * @fileoverview Vertical upvote control for a Forums News Feed story.
 *
 * Optimistically toggles the viewer's vote and settles on the server's
 * row-backed tally, rolling back cleanly if the request fails. Signed-out
 * visitors get an auth prompt callback rather than a failing 401 request.
 *
 * @module debate-comments/forums/ui/ForumNewsVoteButton
 */

import { useEffect, useState } from "react";
import { ArrowBigUp } from "lucide-react";

import { cn } from "../../cn";
import { toggleForumNewsVote } from "../news-client";
import { voteCountLabel, type ForumNewsVoteResult } from "../news-types";

export interface ForumNewsVoteButtonProps {
  storyId: string;
  storyTitle: string;
  voteCount: number;
  viewerHasVoted: boolean;
  /** Signed-out visitors cannot vote; clicking triggers `onRequireAuth` instead of a 401. */
  canVote: boolean;
  /** Called with the settled server state after a successful toggle. */
  onChange?: (result: ForumNewsVoteResult) => void;
  /** Called when a signed-out visitor attempts to vote. */
  onRequireAuth?: () => void;
  className?: string;
}

export function ForumNewsVoteButton({
  storyId,
  storyTitle,
  voteCount,
  viewerHasVoted,
  canVote,
  onChange,
  onRequireAuth,
  className,
}: ForumNewsVoteButtonProps) {
  const [state, setState] = useState({ voted: viewerHasVoted, voteCount });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setState({ voted: viewerHasVoted, voteCount });
  }, [viewerHasVoted, voteCount]);

  async function handleClick() {
    if (pending) return;
    if (!canVote) {
      setError("Sign in to vote on stories.");
      onRequireAuth?.();
      return;
    }

    const previous = state;
    const optimistic = {
      voted: !previous.voted,
      voteCount: Math.max(0, previous.voteCount + (previous.voted ? -1 : 1)),
    };

    setPending(true);
    setError(null);
    setState(optimistic);
    try {
      const settled = await toggleForumNewsVote(storyId);
      setState({ voted: settled.voted, voteCount: settled.voteCount });
      onChange?.(settled);
    } catch (cause: unknown) {
      setState(previous);
      setError(cause instanceof Error ? cause.message : "Could not update your vote.");
    } finally {
      setPending(false);
    }
  }

  return (
    <button
      type="button"
      onClick={() => void handleClick()}
      disabled={pending}
      aria-pressed={state.voted}
      aria-label={
        state.voted
          ? `Remove upvote from "${storyTitle}" (${voteCountLabel(state.voteCount)})`
          : `Upvote "${storyTitle}" (${voteCountLabel(state.voteCount)})`
      }
      title={error ?? (state.voted ? "Remove vote" : canVote ? "Upvote story" : "Sign in to vote")}
      data-voted={state.voted ? "true" : "false"}
      className={cn(
        "inline-flex min-h-14 w-13 shrink-0 flex-col items-center justify-center gap-0.5 rounded-lg border px-1.5 py-1.5 text-xs font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60",
        state.voted
          ? "border-primary bg-primary/10 text-primary shadow-xs hover:bg-primary/15"
          : "border-border bg-background text-muted-foreground hover:border-primary/50 hover:bg-accent/70 hover:text-foreground",
        className,
      )}
    >
      <ArrowBigUp
        className={cn("h-5 w-5 transition-transform", state.voted && "fill-current scale-105")}
        aria-hidden="true"
      />
      <span className="text-sm font-semibold leading-none tabular-nums">{state.voteCount}</span>
    </button>
  );
}
