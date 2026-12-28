"use client";

/**
 * @fileoverview One story card in the Forums News Feed — an upvote column on
 * the left, then topic/source metadata, linked headline, concise summary, and
 * attribution.
 *
 * @module debate-comments/forums/ui/ForumNewsStoryCard
 */

import Link from "next/link";
import { ArrowUpRight, ExternalLink, Sparkles, Trash2 } from "lucide-react";

import { cn } from "../../cn";
import { formatAbsoluteTime, formatRelativeTime } from "../format";
import {
  forumNewsTopicLabel,
  voteCountLabel,
  type ForumNewsStory,
  type ForumNewsTopicId,
  type ForumNewsVoteResult,
} from "../news-types";
import { ForumNewsVoteButton } from "./ForumNewsVoteButton";

export interface ForumNewsStoryCardProps {
  story: ForumNewsStory;
  /** 1-based rank in Trending or Top Voted; top 3 receive a subtle rank pill. */
  rank?: number;
  canVote: boolean;
  canDelete?: boolean;
  deleting?: boolean;
  onVoteChange?: (result: ForumNewsVoteResult) => void;
  onRequireAuth?: () => void;
  onSelectTopic?: (topic: ForumNewsTopicId) => void;
  onDelete?: (storyId: string) => void;
}

function isExternalUrl(url: string): boolean {
  return url.startsWith("http://") || url.startsWith("https://");
}

export function ForumNewsStoryCard({
  story,
  rank,
  canVote,
  canDelete = false,
  deleting = false,
  onVoteChange,
  onRequireAuth,
  onSelectTopic,
  onDelete,
}: ForumNewsStoryCardProps) {
  const posted = formatRelativeTime(story.createdAt);
  const external = story.url ? isExternalUrl(story.url) : false;
  const showRank = typeof rank === "number" && rank >= 1 && rank <= 3;

  return (
    <li
      data-testid="forum-news-story"
      data-story-id={story.id}
      className={cn(
        "flex items-start gap-3.5 rounded-xl border border-border bg-card p-3.5 text-card-foreground transition-colors hover:border-border/80 hover:bg-accent/20 sm:gap-4 sm:p-4",
        story.featured && "border-primary/35 bg-primary/[0.025]",
      )}
    >
      <div className="flex shrink-0 flex-col items-center gap-1.5">
        <ForumNewsVoteButton
          storyId={story.id}
          storyTitle={story.title}
          voteCount={story.voteCount}
          viewerHasVoted={story.viewerHasVoted}
          canVote={canVote}
          onChange={onVoteChange}
          onRequireAuth={onRequireAuth}
        />
        {showRank ? (
          <span
            aria-label={`Rank ${rank}`}
            className={cn(
              "inline-flex items-center rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums",
              rank === 1
                ? "bg-primary/15 text-primary"
                : "bg-muted text-muted-foreground",
            )}
          >
            #{rank}
          </span>
        ) : null}
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          {onSelectTopic ? (
            <button
              type="button"
              onClick={() => onSelectTopic(story.topic)}
              className="rounded-full bg-muted px-2.5 py-0.5 font-medium text-foreground transition-colors hover:bg-accent"
            >
              {forumNewsTopicLabel(story.topic)}
            </button>
          ) : (
            <span className="rounded-full bg-muted px-2.5 py-0.5 font-medium text-foreground">
              {forumNewsTopicLabel(story.topic)}
            </span>
          )}
          <span className="font-medium text-foreground/80">{story.sourceName}</span>
          {story.featured ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 font-medium text-primary">
              <Sparkles className="h-3 w-3" aria-hidden="true" />
              Featured
            </span>
          ) : null}
          <span aria-hidden="true">&middot;</span>
          <time
            dateTime={new Date(story.createdAt * 1000).toISOString()}
            title={formatAbsoluteTime(story.createdAt)}
          >
            {posted}
          </time>
        </div>

        <h3 className="mt-1.5 text-base font-semibold leading-snug text-foreground">
          {story.url ? (
            external ? (
              <a
                href={story.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-baseline gap-1.5 rounded-sm hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span>{story.title}</span>
                <ExternalLink className="h-3.5 w-3.5 shrink-0 translate-y-0.5 text-muted-foreground" aria-hidden="true" />
              </a>
            ) : (
              <Link
                href={story.url}
                prefetch={false}
                className="inline-flex items-baseline gap-1 rounded-sm hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span>{story.title}</span>
                <ArrowUpRight className="h-3.5 w-3.5 shrink-0 translate-y-0.5 text-muted-foreground" aria-hidden="true" />
              </Link>
            )
          ) : (
            <span>{story.title}</span>
          )}
        </h3>

        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{story.summary}</p>

        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span>Shared by {story.author.name}</span>
            <span aria-hidden="true">&middot;</span>
            <span className="tabular-nums">{voteCountLabel(story.voteCount)}</span>
          </div>

          <div className="flex items-center gap-3">
            {story.url ? (
              external ? (
                <a
                  href={story.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-foreground hover:text-primary hover:underline"
                >
                  Open source
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              ) : (
                <Link
                  href={story.url}
                  prefetch={false}
                  className="inline-flex items-center gap-1 font-medium text-foreground hover:text-primary hover:underline"
                >
                  Open on Debate AI
                  <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                </Link>
              )
            ) : null}

            {canDelete && onDelete ? (
              <button
                type="button"
                disabled={deleting}
                onClick={() => onDelete(story.id)}
                className="inline-flex items-center gap-1 text-muted-foreground transition-colors hover:text-destructive disabled:opacity-50"
              >
                <Trash2 className="h-3 w-3" aria-hidden="true" />
                {deleting ? "Removing…" : "Remove"}
              </button>
            ) : null}
          </div>
        </div>
      </div>
    </li>
  );
}
