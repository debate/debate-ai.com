/**
 * @fileoverview The one entrance and exit a peeked sidebar plays, driven by
 * anime.js: the hidden column slides out from the window's left edge while
 * fading in, and slides back (fading out) when it goes.
 *
 * The entrance gives explicit start values, so it always begins off-screen.
 * The exit gives only end values, so an exit that interrupts an entrance
 * carries on from wherever the column is rather than jumping.
 *
 * @module ui/layout/sidebar-peek-animations
 */

import { animate, utils, type AnimationParams, type JSAnimation } from "animejs"

/** Played as the column peeks out. */
export const PEEK_IN: AnimationParams = { translateX: ["-100%", "0%"], opacity: [0, 1], duration: 320, ease: "outExpo" }

/** Played as the column slides away. */
export const PEEK_OUT: AnimationParams = { translateX: "-100%", opacity: 0, duration: 220, ease: "inCubic" }

/** Whether the viewer asked for reduced motion, where the column just appears and goes. */
export function prefersReducedMotion(): boolean {
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches
  } catch {
    return false
  }
}

/** The properties the peek animation moves, at rest. */
const AT_REST = { translateX: "0%", opacity: 1 }

/** Plays the peek entrance or exit on `el`, calling `onComplete` when it finishes. */
export function playPeekAnimation(el: HTMLElement, direction: "in" | "out", onComplete?: () => void): JSAnimation {
  if (direction === "in") utils.set(el, AT_REST)
  el.style.transformOrigin = "left center"
  return animate(el, { ...(direction === "in" ? PEEK_IN : PEEK_OUT), onComplete: () => onComplete?.() })
}
