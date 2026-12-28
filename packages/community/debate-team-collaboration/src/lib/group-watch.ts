/**
 * @fileoverview Group lesson / live lecture watch sessions — a team watches
 * the same round or lecture together and discusses it, planned on a calendar.
 *
 * Pure helpers shared by the Practice-tab panel, the session page, and the
 * `/api/group-watch-sessions` routes. Persistence and HTTP live elsewhere.
 *
 * @module lib/group-watch
 */

/** YouTube video id: 11 characters of `[A-Za-z0-9_-]`. */
export const YOUTUBE_VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;

export const GROUP_WATCH_VIDEO_KINDS = ["round", "lecture"] as const;
export type GroupWatchVideoKind = (typeof GROUP_WATCH_VIDEO_KINDS)[number];

export const GROUP_WATCH_STATUSES = ["scheduled", "live", "ended"] as const;
export type GroupWatchStatus = (typeof GROUP_WATCH_STATUSES)[number];

export const MAX_GROUP_WATCH_TITLE_LENGTH = 120;
export const MAX_GROUP_WATCH_MESSAGE_LENGTH = 2_000;
export const GROUP_WATCH_JOIN_CODE_LENGTH = 6;
export const GROUP_WATCH_SYNC_DRIFT_SECONDS = 1.5;
export const GROUP_WATCH_POLL_MS = 1_000;

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const JOIN_CODE = /^[A-Z0-9]{6}$/;

/** One team watch session: a round or lecture the squad watches together. */
export interface GroupWatchSession {
  id: string;
  hostUserId: string;
  hostName: string;
  organizationId: string | null;
  title: string;
  videoId: string;
  videoTitle: string;
  videoKind: GroupWatchVideoKind;
  status: GroupWatchStatus;
  scheduledDate: string | null;
  scheduledTime: string | null;
  playing: boolean;
  positionSeconds: number;
  playbackUpdatedAt: number;
  createdAt: number;
  updatedAt: number;
}

/** What a client may know: the join code is only for people already in the session. */
export type GroupWatchSessionView = GroupWatchSession & {
  joinCode?: string;
  isHost: boolean;
};

export interface GroupWatchMember {
  userId: string;
  displayName: string;
  joinedAt: number;
}

export interface GroupWatchMessage {
  id: number;
  sessionId: string;
  userId: string;
  displayName: string;
  body: string;
  createdAt: number;
}

export interface GroupWatchCreateDraft {
  title: string;
  videoId: string;
  videoTitle: string;
  videoKind: GroupWatchVideoKind;
  /** `live` starts watching now; `scheduled` puts it on the calendar. */
  start: "now" | "later";
  scheduledDate?: string;
  scheduledTime?: string;
}

export type GroupWatchDraftResult =
  | { ok: true; draft: GroupWatchCreateDraft }
  | { ok: false; error: string };

/** Address of one live or planned session. */
export const GROUP_WATCH_PAGE_HREF = "/practice/watch";

/** Practice sidebar's Practice section, where Group Lessons is mounted. */
export const GROUP_LESSONS_PAGE_HREF = "/practice/debates?section=practice#panel-group-lessons";

export function isYoutubeVideoId(value: unknown): value is string {
  return typeof value === "string" && YOUTUBE_VIDEO_ID.test(value);
}

export function isGroupWatchVideoKind(value: unknown): value is GroupWatchVideoKind {
  return value === "round" || value === "lecture";
}

export function isGroupWatchStatus(value: unknown): value is GroupWatchStatus {
  return value === "scheduled" || value === "live" || value === "ended";
}

export function normalizeGroupWatchTitle(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const title = raw.trim();
  if (!title || title.length > MAX_GROUP_WATCH_TITLE_LENGTH) return null;
  return title;
}

export function normalizeGroupWatchMessage(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const body = raw.trim();
  if (!body || body.length > MAX_GROUP_WATCH_MESSAGE_LENGTH) return null;
  return body;
}

export function normalizeJoinCode(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const code = raw.trim().toUpperCase();
  return JOIN_CODE.test(code) ? code : null;
}

export function isIsoDate(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const match = ISO_DATE.exec(value);
  if (!match) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

export function isClockTime(value: unknown): value is string {
  return typeof value === "string" && TIME.test(value);
}

/** Build a join code from bytes; tests pass a fixed alphabet slice. */
export function joinCodeFromBytes(bytes: Uint8Array): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < GROUP_WATCH_JOIN_CODE_LENGTH; i++) {
    code += alphabet[bytes[i % bytes.length] % alphabet.length];
  }
  return code;
}

export function newJoinCode(random: () => number = Math.random): string {
  const bytes = new Uint8Array(GROUP_WATCH_JOIN_CODE_LENGTH);
  for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(random() * 256);
  return joinCodeFromBytes(bytes);
}

/** Validates a create/schedule form. */
export function parseGroupWatchCreateDraft(input: unknown): GroupWatchDraftResult {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    return { ok: false, error: "Send a session title and a video." };
  }
  const body = input as Record<string, unknown>;
  const title = normalizeGroupWatchTitle(body.title);
  if (!title) return { ok: false, error: "Give the session a title (up to 120 characters)." };
  if (!isYoutubeVideoId(body.videoId)) {
    return { ok: false, error: "Pick a round or lecture from the video library." };
  }
  const videoTitle = normalizeGroupWatchTitle(body.videoTitle) ?? title;
  if (!isGroupWatchVideoKind(body.videoKind)) {
    return { ok: false, error: "A session watches a round or a lecture." };
  }
  const start = body.start === "later" ? "later" : "now";
  if (start === "later") {
    if (!isIsoDate(body.scheduledDate)) {
      return { ok: false, error: "Pick a date on the calendar for this session." };
    }
    if (body.scheduledTime != null && body.scheduledTime !== "" && !isClockTime(body.scheduledTime)) {
      return { ok: false, error: "Use a 24-hour time such as 16:30." };
    }
    return {
      ok: true,
      draft: {
        title,
        videoId: body.videoId,
        videoTitle,
        videoKind: body.videoKind,
        start,
        scheduledDate: body.scheduledDate,
        scheduledTime: typeof body.scheduledTime === "string" && body.scheduledTime ? body.scheduledTime : undefined,
      },
    };
  }
  return {
    ok: true,
    draft: {
      title,
      videoId: body.videoId,
      videoTitle,
      videoKind: body.videoKind,
      start,
    },
  };
}

export function parsePlaybackPatch(input: unknown): { ok: true; playing: boolean; positionSeconds: number } | { ok: false; error: string } {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    return { ok: false, error: "Send whether the video is playing and where it is." };
  }
  const body = input as Record<string, unknown>;
  if (typeof body.playing !== "boolean") {
    return { ok: false, error: "playing must be true or false." };
  }
  if (typeof body.positionSeconds !== "number" || !Number.isFinite(body.positionSeconds) || body.positionSeconds < 0) {
    return { ok: false, error: "positionSeconds must be a time in the video." };
  }
  return { ok: true, playing: body.playing, positionSeconds: Math.min(body.positionSeconds, 24 * 60 * 60) };
}

/**
 * Where a follower should be, given the host's last snapshot.
 * A playing clock advances with wall time so a 1s poll still tracks the host.
 */
export function expectedPlaybackPosition(
  snapshot: { playing: boolean; positionSeconds: number; playbackUpdatedAt: number },
  nowMs: number,
): number {
  if (!snapshot.playing) return snapshot.positionSeconds;
  const elapsed = Math.max(0, (nowMs - snapshot.playbackUpdatedAt) / 1000);
  return snapshot.positionSeconds + elapsed;
}

/** Whether a follower should seek to catch the host. */
export function shouldSeekToHost(localSeconds: number, expectedSeconds: number, drift = GROUP_WATCH_SYNC_DRIFT_SECONDS): boolean {
  return Math.abs(localSeconds - expectedSeconds) > drift;
}

export function buildGroupWatchOpenHref(sessionId: string, joinCode?: string): string {
  const path = `${GROUP_WATCH_PAGE_HREF}/${encodeURIComponent(sessionId)}`;
  return joinCode ? `${path}?code=${encodeURIComponent(joinCode)}` : path;
}

/** Sessions planned or started on one calendar day. */
export function sessionsOnDate<T extends GroupWatchSession>(sessions: readonly T[], isoDate: string): T[] {
  return sessions
    .filter((session) => session.scheduledDate === isoDate || (!session.scheduledDate && toLocalDate(session.createdAt) === isoDate))
    .slice()
    .sort((a, b) => (a.scheduledTime ?? "").localeCompare(b.scheduledTime ?? "") || a.createdAt - b.createdAt);
}

export function toLocalDate(epochMs: number): string {
  const date = new Date(epochMs);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Count of sessions per `YYYY-MM-DD` for calendar dots. */
export function countSessionsByDate(sessions: readonly GroupWatchSession[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const session of sessions) {
    const date = session.scheduledDate ?? toLocalDate(session.createdAt);
    counts[date] = (counts[date] ?? 0) + 1;
  }
  return counts;
}

/** Whether this viewer may open the session without presenting a join code. */
export function canAccessGroupWatchSession(input: {
  session: Pick<GroupWatchSession, "hostUserId" | "organizationId">;
  userId: string;
  organizationMemberIds?: ReadonlySet<string> | null;
  alreadyJoined?: boolean;
  joinCode?: string | null;
  sessionJoinCode: string;
}): boolean {
  if (input.userId === input.session.hostUserId) return true;
  if (input.alreadyJoined) return true;
  if (
    input.session.organizationId &&
    input.organizationMemberIds?.has(input.userId)
  ) {
    return true;
  }
  const code = normalizeJoinCode(input.joinCode);
  return Boolean(code && code === input.sessionJoinCode);
}
