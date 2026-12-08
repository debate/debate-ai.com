/**
 * @fileoverview Intro banner for the rankings All time listings
 * (`/rank/<format>?season=all-time`): the "All Time Greatest Legends" title
 * over a strip of drifting sparkles, with the trophy-goat icon above the
 * title. Mounted on those pages through {@link GoatLegendsBannerProvider} in
 * `@debate-ai/rankings/leaderboard` (this package depends on rankings, so the
 * rankings UI takes the banner via a slot rather than importing it).
 *
 * The title itself is drawn as a halftone of dots: a dot-grid mask over a
 * white-to-sky gradient fill. On mount the dots grow out of nothing while the
 * text un-blurs, then the grid drifts slowly so the letters shimmer. Readers
 * who prefer reduced motion get the finished dotted title with no animation.
 *
 * Under the trophy, a ticker scrolls the 20 best teams of all time
 * ({@link GoatTopTeamsTicker}). Beside the trophy, links open each division's
 * All time rankings ({@link GoatRankingsLinks}).
 *
 * The trophy links to `/videos/goat` (the sidebar Hall of Fame). Hovering or
 * clicking still plays a randomly chosen effect (spin, bounce, wobble, flip,
 * glow, confetti burst…), never the same one twice in a row, without blocking
 * that navigation. Reduced motion turns these effects off too.
 *
 * Adapted from Aceternity's sparkles demo. The banner is shorter than the
 * demo's 40rem and the sparkle strip is capped at the container's width,
 * because it sits above the All time list rather than filling a landing page,
 * and must not overflow a phone screen.
 *
 * @module components/category-gallery/GoatSparklesHeading
 */

"use client";

import React from "react";
import { SparklesCore } from "../../../ui/effects/sparkles";
import { GoatRankingsLinks } from "./GoatRankingsLinks";
import { GoatTopTeamsTicker } from "./GoatTopTeamsTicker";
import {
  GoatTrophyButton,
  TROPHY_EFFECTS,
  TROPHY_FX_CSS,
  pickTrophyEffect,
  type TrophyEffect,
} from "./GoatTrophyButton";

export const GOAT_HEADING_TITLE = "All Time Greatest Legends";
export { TROPHY_EFFECTS, pickTrophyEffect, type TrophyEffect };

/**
 * Keyframes and the dot mask for the title. `--goat-dot` is registered so the
 * dot radius can animate; browsers without `@property` show the end state.
 */
const GOAT_DOTS_CSS = `
@property --goat-dot { syntax: "<length>"; inherits: false; initial-value: 1.7px; }
.goat-dots-title {
  --goat-dot: 1.7px;
  -webkit-mask-image: radial-gradient(circle, #000 var(--goat-dot), transparent calc(var(--goat-dot) + 0.6px));
  mask-image: radial-gradient(circle, #000 var(--goat-dot), transparent calc(var(--goat-dot) + 0.6px));
  -webkit-mask-size: 4px 4px;
  mask-size: 4px 4px;
  animation: goat-dots-in 1.8s cubic-bezier(0.2, 0.7, 0.2, 1) both, goat-dots-drift 8s linear 1.8s infinite;
}
@keyframes goat-dots-in {
  from { --goat-dot: 0px; opacity: 0; filter: blur(8px); transform: scale(1.08); }
  50% { opacity: 1; }
  to { --goat-dot: 1.7px; opacity: 1; filter: blur(0); transform: scale(1); }
}
@keyframes goat-dots-drift {
  from { -webkit-mask-position: 0 0; mask-position: 0 0; }
  to { -webkit-mask-position: 4px 4px; mask-position: 4px 4px; }
}
@media (prefers-reduced-motion: reduce) {
  .goat-dots-title { animation: none; }
}
`;

export function GoatSparklesHeading() {
  return (
    <div className="mb-3 flex w-full flex-col items-center justify-center overflow-hidden rounded-md bg-black pb-4 pt-8 sm:pt-10">
      <style>{GOAT_DOTS_CSS + TROPHY_FX_CSS}</style>
      <h1 className="goat-dots-title relative z-20 bg-gradient-to-b from-white via-indigo-200 to-sky-400 bg-clip-text px-4 text-center text-3xl font-extrabold text-transparent md:text-5xl lg:text-6xl">
        {GOAT_HEADING_TITLE}
      </h1>
      <div className="relative w-full max-w-[40rem]">
        {/* Sparkle strip behind the trophy row. */}
        <div className="absolute inset-x-0 top-0 h-[160px]" aria-hidden>
          {/* Gradients */}
          <div className="absolute inset-x-[12.5%] top-0 h-[2px] w-3/4 bg-gradient-to-r from-transparent via-indigo-500 to-transparent blur-sm" />
          <div className="absolute inset-x-[12.5%] top-0 h-px w-3/4 bg-gradient-to-r from-transparent via-indigo-500 to-transparent" />
          <div className="absolute inset-x-[37.5%] top-0 h-[5px] w-1/4 bg-gradient-to-r from-transparent via-sky-500 to-transparent blur-sm" />
          <div className="absolute inset-x-[37.5%] top-0 h-px w-1/4 bg-gradient-to-r from-transparent via-sky-500 to-transparent" />

          {/* Core component */}
          <SparklesCore
            background="transparent"
            minSize={0.4}
            maxSize={1}
            particleDensity={1200}
            className="h-full w-full"
            particleColor="#FFFFFF"
          />

          {/* Radial gradient to prevent sharp edges */}
          <div className="absolute inset-0 h-full w-full bg-black [mask-image:radial-gradient(350px_200px_at_top,transparent_20%,white)]" />
        </div>

        {/* The trophy with the four all-time rankings links beside it: two on
            each side from `sm` up, stacked under it below that. */}
        <div className="relative z-20 flex flex-col items-center gap-3 px-3 sm:grid sm:grid-cols-[1fr_auto_1fr] sm:gap-4 sm:px-0">
          <div className="sm:col-start-2 sm:row-start-1">
            <GoatTrophyButton injectStyles={false} />
          </div>
          <GoatRankingsLinks side="left" className="sm:col-start-1 sm:row-start-1" />
          <GoatRankingsLinks side="right" className="sm:col-start-3 sm:row-start-1" />
        </div>
      </div>
      {/* The 20 best partnerships of all time, scrolling under the trophy. */}
      <GoatTopTeamsTicker />
    </div>
  );
}
