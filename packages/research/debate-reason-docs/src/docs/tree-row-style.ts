/**
 * Shared row chrome for Topic Starters (`TopicStarterTree`) and My Personal
 * Documents (`FileTree`). Those two trees used folder/file icons plus a 14–16px
 * indent per level, which crowded the narrow sidebar. Rows now keep the
 * expand chevron, drop the icons, step in by a shorter indent, and draw a
 * vertical guide under an open folder. Folder names are bold small caps and
 * shrink as they nest; file names stay sentence case at the body size.
 */

import { cn } from "../ui/lib/utils"

/** Left inset of a top-level row, in px. Nested levels add {@link TREE_INDENT_PX}. */
export const TREE_ROW_PAD_PX = 6

/** Extra left padding per nesting level. Smaller than the old 14–16px step
 *  so the guide line, not empty space, shows the hierarchy. */
export const TREE_INDENT_PX = 10

export function treeRowPaddingLeft(depth: number): number {
  return TREE_ROW_PAD_PX + depth * TREE_INDENT_PX
}

/** Horizontal centre of the expand chevron, used to place the guide line. */
export function treeGuideLeft(depth: number): number {
  return treeRowPaddingLeft(depth) + 7
}

/** Folder names: bold small caps, larger at the top of the tree. */
export function folderNameClass(depth: number): string {
  return cn(
    "font-bold tracking-wide [font-variant:small-caps]",
    depth <= 0 ? "text-[15px] leading-5" : depth === 1 ? "text-[13px] leading-5" : "text-xs leading-4",
  )
}

/** File names keep the tree's body size, weight and case. */
export const FILE_NAME_CLASS = "text-sm font-normal"

/** The vertical guide under an open folder. Positioned by the tree. */
export const TREE_GUIDE_CLASS = "pointer-events-none absolute top-0 bottom-0 w-px bg-border/80"
