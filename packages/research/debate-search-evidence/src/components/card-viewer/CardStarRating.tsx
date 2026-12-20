"use client";

/**
 * @fileoverview 1–3 star rating control for the research quote / card content
 * view. Optimistic like {@link ForumLikeButton}: the count moves on click,
 * then settles on what the server reports.
 *
 * @module components/card-viewer/CardStarRating
 */

import { useEffect, useState } from "react";
import { Star } from "lucide-react";
import { Button } from "../../ui/primitives/button";
import {
  corpusCardRatingKey,
  fetchCardRating,
  formatCardRatingCount,
  setCardRating,
  type CardRatingStars,
  type CardRatingSummary,
} from "../../lib/card-ratings-client";
import { cn } from "../../ui/lib/utils";

export interface CardStarRatingProps {
  /** Corpus card id from the search result. */
  cardId: number;
  className?: string;
}

const EMPTY: Omit<CardRatingSummary, "cardKey"> = {
  ratingCount: 0,
  starsTotal: 0,
  averageStars: null,
  viewerStars: null,
};

export function CardStarRating({ cardId, className }: CardStarRatingProps) {
  const cardKey = corpusCardRatingKey(cardId);
  const [state, setState] = useState<Omit<CardRatingSummary, "cardKey">>(EMPTY);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoaded(false);
    setError(null);
    setState(EMPTY);
    void fetchCardRating(cardKey)
      .then((summary) => {
        if (cancelled) return;
        setState({
          ratingCount: summary.ratingCount,
          starsTotal: summary.starsTotal,
          averageStars: summary.averageStars,
          viewerStars: summary.viewerStars,
        });
        setLoaded(true);
      })
      .catch((cause: unknown) => {
        if (cancelled) return;
        setError(cause instanceof Error ? cause.message : "Could not load ratings.");
        setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [cardKey]);

  async function rate(stars: CardRatingStars) {
    if (pending) return;
    const previous = state;
    const nextStars: CardRatingStars | null = previous.viewerStars === stars ? null : stars;
    const deltaPeople =
      previous.viewerStars == null && nextStars != null ? 1 : previous.viewerStars != null && nextStars == null ? -1 : 0;
    const deltaStars =
      (nextStars ?? 0) - (previous.viewerStars ?? 0);
    setPending(true);
    setError(null);
    setState({
      ratingCount: Math.max(0, previous.ratingCount + deltaPeople),
      starsTotal: Math.max(0, previous.starsTotal + deltaStars),
      averageStars: null,
      viewerStars: nextStars,
    });
    try {
      const settled = await setCardRating(cardKey, nextStars);
      setState({
        ratingCount: settled.ratingCount,
        starsTotal: settled.starsTotal,
        averageStars: settled.averageStars,
        viewerStars: settled.viewerStars,
      });
    } catch (cause: unknown) {
      setState(previous);
      setError(cause instanceof Error ? cause.message : "Could not save your rating.");
    } finally {
      setPending(false);
    }
  }

  const countLabel = formatCardRatingCount(state.ratingCount);
  const averageHint =
    state.averageStars != null ? ` · avg ${state.averageStars}` : "";

  return (
    <div
      className={cn("inline-flex flex-wrap items-center gap-2 text-xs text-muted-foreground", className)}
      data-testid="card-star-rating"
    >
      <div className="inline-flex items-center gap-0.5" role="group" aria-label="Rate this card">
        {([1, 2, 3, 4, 5] as const).map((stars) => {
          const filled = (state.viewerStars ?? 0) >= stars;
          return (
            <Button
              key={stars}
              type="button"
              variant="ghost"
              size="sm"
              disabled={pending || !loaded}
              aria-pressed={state.viewerStars === stars}
              aria-label={
                state.viewerStars === stars
                  ? `Clear your ${stars}-star rating`
                  : `Rate ${stars} star${stars === 1 ? "" : "s"}`
              }
              title={error ?? (state.viewerStars === stars ? "Click again to clear" : `Rate ${stars}`)}
              className="h-8 w-8 px-0"
              onClick={() => void rate(stars)}
            >
              <Star
                className={cn("h-4 w-4", filled ? "fill-amber-400 text-amber-500" : "text-muted-foreground")}
                aria-hidden="true"
              />
            </Button>
          );
        })}
      </div>
      <span className="tabular-nums" title={`${countLabel}${averageHint}`}>
        {loaded ? countLabel : "…"}
      </span>
      {error ? (
        <span className="text-destructive" role="alert">
          {error}
        </span>
      ) : null}
    </div>
  );
}
