/**
 * @fileoverview Account-linked flow cloud save — TODO.md idea #17 ("User
 * Settings — account-linked debate preferences"), follow-up (3), "flows"
 * half. Pure validation/derivation helpers shared by the `/api/flows`
 * D1-backed routes (`apps/debate-ai.com`) and the `FlowHistoryDialog` cloud
 * UI, kept framework/fetch-free so both sides agree on what a "valid saved
 * flow" is without duplicating logic, mirroring `state/userSettings.ts`'s
 * split for the settings slice.
 *
 * @module state/savedFlows
 */

import type { ArgumentType, Box, EvidenceStatus, Flow } from "../types/flow";

/** Hard cap on a single flow's JSON size, generous for even a very long flow but well short of D1's row-size limits. */
export const MAX_SAVED_FLOW_BYTES = 2_000_000;

/** Recursion depth cap for `Box.children`, guarding the validator (and D1) against pathological/malicious nesting. */
const MAX_BOX_DEPTH = 200;

function isBox(value: unknown, depth: number): value is Box {
  if (depth > MAX_BOX_DEPTH) return false;
  if (typeof value !== "object" || value === null) return false;
  const box = value as Record<string, unknown>;
  if (typeof box.content !== "string") return false;
  if (typeof box.index !== "number") return false;
  if (typeof box.level !== "number") return false;
  if (typeof box.focus !== "boolean") return false;
  if (!Array.isArray(box.children)) return false;
  if (!isOptional(box.empty, isBoolean) || !isOptional(box.crossed, isBoolean) || !isOptional(box.isHeading, isBoolean)) return false;
  if (!isOptional(box.placeholder, isString) || !isOptional(box.authorId, isString)) return false;
  if (box.argumentType !== undefined && !Object.hasOwn(ARGUMENT_TYPES, box.argumentType as string)) return false;
  if (box.evidenceStatus !== undefined && !Object.hasOwn(EVIDENCE_STATUSES, box.evidenceStatus as string)) return false;
  return box.children.every((child) => isBox(child, depth + 1));
}

/** Every `ArgumentType`, keyed so a new one in `types/flow.ts` fails typecheck here until it is accepted. */
const ARGUMENT_TYPES: Record<ArgumentType, true> = {
  contention: true,
  link: true,
  impact: true,
  turn: true,
  answer: true,
  extension: true,
};

/** Every `EvidenceStatus`, keyed the same way as {@link ARGUMENT_TYPES}. */
const EVIDENCE_STATUSES: Record<EvidenceStatus, true> = { cited: true, contested: true, unverified: true };

/** The values `Flow.winner` may hold. */
const FLOW_WINNERS: ReadonlyArray<NonNullable<Flow["winner"]>> = ["aff", "neg", "undecided"];

const isBoolean = (value: unknown): value is boolean => typeof value === "boolean";
const isString = (value: unknown): value is string => typeof value === "string";
const isFiniteNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

/** An optional field passes when it is absent (`undefined`) or meets `check`; `null` is not absent. */
function isOptional(value: unknown, check: (value: unknown) => boolean): boolean {
  return value === undefined || check(value);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** `Flow.speechDocs`: speech name → markdown text. */
function isSpeechDocs(value: unknown): boolean {
  return isPlainObject(value) && Object.values(value).every(isString);
}

/** `Flow.sharedSpeeches`: speech name → when it was sent and to whom. */
function isSharedSpeeches(value: unknown): boolean {
  if (!isPlainObject(value)) return false;
  return Object.values(value).every(
    (shared) =>
      isPlainObject(shared) &&
      isFiniteNumber(shared.timestamp) &&
      Array.isArray(shared.emails) &&
      shared.emails.every(isString),
  );
}

/** `documents.id` and round ids are positive safe integers. */
const isPositiveId = (value: unknown): boolean => Number.isSafeInteger(value) && (value as number) > 0;

/**
 * Structural validator for an untrusted (e.g. parsed request-body JSON)
 * value claiming to be a `Flow`. Checks required fields and recursively
 * validates the `children` `Box` tree. Optional fields — on the flow
 * (`speechDocs`, `sharedSpeeches`, `archived`, `roundId`, `speechNumber`,
 * `winner`, `savedDocId`) and on each box (`empty`, `crossed`, `isHeading`,
 * `placeholder`, `authorId`, `argumentType`, `evidenceStatus`) — are only
 * checked when present, but then must have their declared shape: a saved
 * flow is read back by every device, so a wrong type (a `null`, a string
 * id, an unknown winner) must not reach D1. Unknown extra fields pass.
 */
export function isValidFlow(value: unknown): value is Flow {
  if (typeof value !== "object" || value === null) return false;
  const flow = value as Record<string, unknown>;

  if (typeof flow.content !== "string") return false;
  if (typeof flow.level !== "number") return false;
  if (!Array.isArray(flow.columns) || !flow.columns.every((c) => typeof c === "string")) return false;
  if (typeof flow.invert !== "boolean") return false;
  if (typeof flow.focus !== "boolean") return false;
  if (typeof flow.index !== "number") return false;
  if (!Array.isArray(flow.lastFocus) || !flow.lastFocus.every((n) => typeof n === "number")) return false;
  if (!Array.isArray(flow.children) || !flow.children.every((child) => isBox(child, 0))) return false;
  if (typeof flow.id !== "number") return false;

  if (!isOptional(flow.speechDocs, isSpeechDocs)) return false;
  if (!isOptional(flow.sharedSpeeches, isSharedSpeeches)) return false;
  if (!isOptional(flow.archived, isBoolean)) return false;
  if (!isOptional(flow.roundId, isFiniteNumber)) return false;
  if (!isOptional(flow.speechNumber, isFiniteNumber)) return false;
  if (flow.winner !== undefined && !FLOW_WINNERS.includes(flow.winner as NonNullable<Flow["winner"]>)) return false;
  if (!isOptional(flow.savedDocId, isPositiveId)) return false;

  return true;
}

/**
 * Derives a short display label for a saved flow from its `content`, so
 * `GET /api/flows`'s list view doesn't need to parse every row's full
 * `data` blob just to show something to the user. Mirrors
 * `FlowHistoryDialog`'s own `flow.content || "Speech ${flow.speechNumber}"`
 * fallback for an untitled flow.
 */
export function deriveFlowLabel(flow: Pick<Flow, "content" | "speechNumber">): string {
  const trimmed = flow.content.trim();
  if (trimmed.length > 0) return trimmed.slice(0, 120);
  return flow.speechNumber !== undefined ? `Speech ${flow.speechNumber}` : "Untitled flow";
}

/** A saved flow's list-view summary — everything `GET /api/flows` returns without the full `data` blob. */
export type SavedFlowSummary = {
  clientId: number;
  label: string;
  updatedAt: string;
};

/**
 * Optimistic-concurrency check for `PUT /api/flows/[clientId]`: is a save
 * about to clobber a version the caller doesn't know about?
 *
 * `currentUpdatedAt` is the currently-saved row's `updatedAt` (ISO string),
 * or `null` if no row exists yet for this `(userId, clientId)` — a brand
 * new save never conflicts. `baseUpdatedAt` is what the caller believes is
 * saved: the `updatedAt` from the last list/load/save response it saw, or
 * `null`/`undefined` if it has no idea a saved version might already exist
 * (e.g. it never opened the "Saved to account" tab this session). An
 * unknown baseline against an existing row is treated as a conflict rather
 * than allowed through, so a save can't silently overwrite a version the
 * caller never saw.
 */
export function hasFlowSaveConflict(
  currentUpdatedAt: string | null,
  baseUpdatedAt: string | null | undefined,
): boolean {
  if (currentUpdatedAt === null) return false;
  return baseUpdatedAt == null || baseUpdatedAt !== currentUpdatedAt;
}
