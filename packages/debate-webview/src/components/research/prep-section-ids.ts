/**
 * @fileoverview The Round Prep tab ids of the Research Workspace.
 *
 * The Prep Workspace (`/practice/prep`) merged into the Research Workspace
 * (`/research`) as its "Round Prep" tab group, under the same `?section=` ids.
 * Kept free of React (and of `"use client"`) so type-only importers stay cheap.
 *
 * @module components/research/prep-section-ids
 */

/** One Round Prep tab per prep tool. Also the `?section=` URL values. */
export type PrepSectionId = "briefings" | "strategy" | "opponents" | "judges" | "notes" | "stats"
