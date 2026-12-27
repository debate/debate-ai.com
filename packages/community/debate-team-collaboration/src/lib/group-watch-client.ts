/**
 * @fileoverview Browser calls for group watch sessions. The Practice panel
 * and the session page talk to `/api/group-watch-sessions`; a 401 means the
 * visitor needs to sign in, and a 503 that the server is busy.
 *
 * @module lib/group-watch-client
 */

import type {
  GroupWatchCreateDraft,
  GroupWatchMember,
  GroupWatchMessage,
  GroupWatchSessionView,
} from "./group-watch";

const ENDPOINT = "/api/group-watch-sessions";

async function readError(res: Response, fallback: string): Promise<string> {
  try {
    const payload = (await res.json()) as { error?: string };
    return payload?.error ?? fallback;
  } catch {
    return fallback;
  }
}

export class GroupWatchRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/**
 * Whether trying the same request again could work: the server was busy or
 * unreachable, rather than refusing (signed out, wrong join code, no session).
 */
export function canRetryGroupWatch(error: unknown): boolean {
  return !(error instanceof GroupWatchRequestError) || error.status >= 500;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: { "content-type": "application/json", ...(init?.headers ?? {}) },
  });
  if (!res.ok) {
    throw new GroupWatchRequestError(await readError(res, "The group watch request failed."), res.status);
  }
  return (await res.json()) as T;
}

export function listGroupWatchSessions(): Promise<{ sessions: GroupWatchSessionView[] }> {
  return request(ENDPOINT);
}

export function createGroupWatchSession(draft: GroupWatchCreateDraft): Promise<{ session: GroupWatchSessionView }> {
  return request(ENDPOINT, { method: "POST", body: JSON.stringify(draft) });
}

export function getGroupWatchSession(sessionId: string, joinCode?: string): Promise<{
  session: GroupWatchSessionView;
  members: GroupWatchMember[];
}> {
  const query = joinCode ? `?code=${encodeURIComponent(joinCode)}` : "";
  return request(`${ENDPOINT}/${encodeURIComponent(sessionId)}${query}`);
}

export function joinGroupWatchSession(sessionId: string, joinCode?: string): Promise<{
  session: GroupWatchSessionView;
  members: GroupWatchMember[];
}> {
  return request(`${ENDPOINT}/${encodeURIComponent(sessionId)}/join`, {
    method: "POST",
    body: JSON.stringify(joinCode ? { code: joinCode } : {}),
  });
}

export function startGroupWatchSession(sessionId: string): Promise<{ session: GroupWatchSessionView }> {
  return request(`${ENDPOINT}/${encodeURIComponent(sessionId)}/start`, { method: "POST", body: "{}" });
}

export function endGroupWatchSession(sessionId: string): Promise<{ session: GroupWatchSessionView }> {
  return request(`${ENDPOINT}/${encodeURIComponent(sessionId)}/end`, { method: "POST", body: "{}" });
}

export function publishGroupWatchPlayback(
  sessionId: string,
  playback: { playing: boolean; positionSeconds: number },
): Promise<{ session: GroupWatchSessionView }> {
  return request(`${ENDPOINT}/${encodeURIComponent(sessionId)}/playback`, {
    method: "PATCH",
    body: JSON.stringify(playback),
  });
}

export function listGroupWatchMessages(sessionId: string, joinCode?: string): Promise<{ messages: GroupWatchMessage[] }> {
  const query = joinCode ? `?code=${encodeURIComponent(joinCode)}` : "";
  return request(`${ENDPOINT}/${encodeURIComponent(sessionId)}/messages${query}`);
}

export function postGroupWatchMessage(
  sessionId: string,
  body: string,
  joinCode?: string,
): Promise<{ message: GroupWatchMessage }> {
  return request(`${ENDPOINT}/${encodeURIComponent(sessionId)}/messages`, {
    method: "POST",
    body: JSON.stringify(joinCode ? { body, code: joinCode } : { body }),
  });
}
