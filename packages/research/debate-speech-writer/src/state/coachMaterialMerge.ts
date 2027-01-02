/**
 * @fileoverview Decides which copy of a coach material to keep when this
 * browser and the account both hold it but the copies differ. Pure: the
 * account merge (`hooks/useCoachMaterialsSync.ts`) does the reading and writing.
 *
 * @module state/coachMaterialMerge
 */

import type { CoachMaterial } from "../coach/team-coach-materials";

/** The fields a version snapshot holds: what the material says, without its review. */
type CoachMaterialContent = Pick<CoachMaterial, "kind" | "title" | "topic" | "tags" | "text">;

/** Whether two copies of a material match, review included. The account mixes its row's `updatedAt` into the ones it lists. */
export function isSameMaterial(a: CoachMaterial, b: CoachMaterial): boolean {
  const comparable = (material: CoachMaterial) => JSON.stringify({ ...material, updatedAt: undefined });
  return comparable(a) === comparable(b);
}

/** Whether two copies (or a copy and a version snapshot) say the same thing, whatever their review. */
export function hasSameContent(a: CoachMaterialContent, b: CoachMaterialContent): boolean {
  const content = ({ kind, title, topic, tags, text }: CoachMaterialContent) =>
    JSON.stringify([kind, title, topic ?? "", tags, text]);
  return content(a) === content(b);
}

/** What this browser knows about its own copy. */
export interface LocalCopyState {
  /** The account held this exact copy, so any difference was made on another device. */
  synced: boolean;
  /** Its content was saved here and that save isn't known to have reached the account. */
  edited: boolean;
}

/**
 * Picks the copy to keep.
 *
 * - A synced copy gives way to the account's.
 * - With the same content, the later review wins.
 * - An unsent edit wins over the account's content.
 * - Otherwise the account wins. That covers an unsent review of text that has
 *   since changed elsewhere (the review wasn't of the new text), and a copy
 *   whose history isn't known, which may simply be old.
 */
export function pickCoachMaterial(
  local: CoachMaterial,
  account: CoachMaterial,
  { synced, edited }: LocalCopyState,
): "same" | "local" | "account" {
  if (isSameMaterial(local, account)) return "same";
  if (synced) return "account";
  if (hasSameContent(local, account)) {
    return (local.reviewedAt ?? 0) > (account.reviewedAt ?? 0) ? "local" : "account";
  }
  return edited ? "local" : "account";
}
