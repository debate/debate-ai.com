/**
 * @file docs-edit-suggestions.ts
 * @description Rules shared by the docs toolbar "Suggest edits" flow
 * (`components/guides/suggest-edits.tsx`) and `POST /api/docs-edit-suggestions`:
 * field limits, text cleaning, honeypot handling, and statuses for the admin
 * Content → Docs edits queue.
 *
 * Anyone may suggest (signed in or not). Suggestions are stored as Markdown
 * (original page text + proposed edit) and shown as plain text in admin.
 *
 * No imports, so the client, API route, and tests can all use the same rules.
 */

/** Longest original or proposed page text (a long docs/journal page). */
export const MAX_DOCS_EDIT_TEXT_LENGTH = 200_000;
/** Shortest meaningful proposed edit. */
export const MAX_DOCS_EDIT_TITLE_LENGTH = 500;
export const MAX_DOCS_EDIT_NOTE_LENGTH = 2_000;

/** One anonymous sender may file this many page-edit suggestions per window. */
export const DOCS_EDIT_RATE_LIMIT = { perHour: 5, perDay: 20 } as const;
/** Pending suggestions kept per page; past this, new ones wait. */
export const MAX_PENDING_PER_PAGE = 25;

/** A docs or journal page path, e.g. `/docs/features/history`. */
const PAGE_PATTERN = /^\/(?:docs|journal)\/[A-Za-z0-9][A-Za-z0-9\-_/]{0,180}$/;

/** The journal's pages moved from `/docs/journal/…` to `/journal/…`. */
function currentPagePath(page: string): string {
  return page.replace(/^\/docs\/journal(?=\/)/, "/journal");
}

export const DOCS_EDIT_STATUSES = ["pending", "approved", "dismissed"] as const;
export type DocsEditStatus = (typeof DOCS_EDIT_STATUSES)[number];

export function isDocsEditStatus(value: unknown): value is DocsEditStatus {
  return typeof value === "string" && (DOCS_EDIT_STATUSES as readonly string[]).includes(value);
}

/** A validated docs-edit suggestion, ready to store. */
export interface DocsEditSuggestionInput {
  /** The docs/journal page path, without a hash. */
  page: string;
  /** Page title as the reader saw it. */
  title: string;
  /** Processed Markdown (or plain text) at edit start. */
  original: string;
  /** Edited Markdown (or plain text) the reader is proposing. */
  proposed: string;
  /** Optional note for reviewers. */
  note: string;
}

export type ParsedDocsEdit =
  | { ok: true; value: DocsEditSuggestionInput }
  | { ok: false; error: string; /** A bot filled the honeypot; answer as if it worked. */ honeypot?: boolean };

/** Drops control characters (keeping tabs and newlines) and normalises line endings. */
export function cleanDocsEditText(value: string): string {
  return value
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{4,}/g, "\n\n\n")
    .trim();
}

function field(raw: Record<string, unknown>, key: string): string {
  const value = raw[key];
  return typeof value === "string" ? cleanDocsEditText(value) : "";
}

/** Checks a request body; returns the cleaned suggestion or the first problem. */
export function parseDocsEditSuggestion(body: unknown): ParsedDocsEdit {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, error: "Send the page and the text you are suggesting." };
  }
  const raw = body as Record<string, unknown>;

  if (typeof raw.website === "string" && raw.website.trim() !== "") {
    return { ok: false, error: "Could not send that.", honeypot: true };
  }

  const page = typeof raw.page === "string" ? currentPagePath(raw.page.trim().replace(/\/+$/, "")) : "";
  if (!PAGE_PATTERN.test(page)) {
    return { ok: false, error: "That page could not be identified." };
  }

  const original = field(raw, "original");
  const proposed = field(raw, "proposed");
  if (!proposed) return { ok: false, error: "Edit the page text before submitting." };
  if (original.length > MAX_DOCS_EDIT_TEXT_LENGTH || proposed.length > MAX_DOCS_EDIT_TEXT_LENGTH) {
    return {
      ok: false,
      error: `The text is limited to ${MAX_DOCS_EDIT_TEXT_LENGTH.toLocaleString("en-US")} characters.`,
    };
  }
  if (proposed === original) {
    return { ok: false, error: "Change something in the page text before submitting." };
  }

  const title = field(raw, "title").replace(/\s+/g, " ").slice(0, MAX_DOCS_EDIT_TITLE_LENGTH);
  const note = field(raw, "note").slice(0, MAX_DOCS_EDIT_NOTE_LENGTH);

  return { ok: true, value: { page, title, original, proposed, note } };
}

/** "in 1 hour" / "in 12 minutes" / "in a minute" for a wait of `seconds`. */
export function describeDocsEditWait(seconds: number): string {
  const minutes = Math.ceil(Math.max(0, seconds) / 60);
  if (minutes >= 120) return `in ${Math.ceil(minutes / 60)} hours`;
  if (minutes >= 60) return "in 1 hour";
  if (minutes <= 1) return "in a minute";
  return `in ${minutes} minutes`;
}

/** One row of `GET /api/admin/docs-edit-suggestions`. */
export interface AdminDocsEditSuggestion {
  id: string;
  page: string;
  title: string;
  original: string;
  proposed: string;
  note: string;
  status: DocsEditStatus;
  userId: string | null;
  userName: string | null;
  createdAt: string;
  resolvedAt: string | null;
  resolvedBy: string | null;
}

/** localStorage key for an in-progress draft on a page. */
export function docsEditDraftStorageKey(page: string): string {
  return `docs-suggest-edit-draft:${currentPagePath(page)}`;
}

/** localStorage key for suggestions this browser has submitted (admin mirror). */
export const DOCS_EDIT_SUBMITTED_STORAGE_KEY = "docs-suggest-edits-submitted";

/** Cap how many submitted suggestions this browser keeps. */
export const MAX_LOCAL_SUBMITTED_SUGGESTIONS = 50;

export interface LocalSubmittedDocsEdit {
  id: string;
  page: string;
  title: string;
  proposed: string;
  note: string;
  submittedAt: string;
}
