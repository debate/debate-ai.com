/**
 * @fileoverview The package entry point exports the group-watch helpers the
 * web app's `/api/group-watch-sessions` routes, `lib/group-watch/server.ts`
 * and the account export (`saved-group-lessons.ts`) import. A merge once kept
 * only the Team Calendar link exports and dropped these, which left the routes
 * importing `undefined`.
 */
import { describe, expect, it } from "vite-plus/test";
import * as entry from "../src/index";
import * as groupWatch from "../src/lib/group-watch";

const HELPERS = [
  "buildGroupWatchOpenHref",
  "canAccessGroupWatchSession",
  "countSessionsByDate",
  "expectedPlaybackPosition",
  "isGroupWatchStatus",
  "isGroupWatchVideoKind",
  "isYoutubeVideoId",
  "newJoinCode",
  "normalizeGroupWatchMessage",
  "normalizeJoinCode",
  "parseGroupWatchCreateDraft",
  "parsePlaybackPatch",
  "sessionsOnDate",
  "shouldSeekToHost",
] as const;

const CONSTANTS = ["GROUP_LESSONS_PAGE_HREF", "GROUP_WATCH_PAGE_HREF", "GROUP_WATCH_POLL_MS", "MAX_GROUP_WATCH_MESSAGE_LENGTH", "MAX_GROUP_WATCH_TITLE_LENGTH"] as const;

describe("package entry: group watch", () => {
  it.each(HELPERS)("exports %s from lib/group-watch", (name) => {
    expect(typeof (entry as Record<string, unknown>)[name]).toBe("function");
    expect((entry as Record<string, unknown>)[name]).toBe((groupWatch as Record<string, unknown>)[name]);
  });

  it.each(CONSTANTS)("exports %s", (name) => {
    expect((entry as Record<string, unknown>)[name]).toBe((groupWatch as Record<string, unknown>)[name]);
    expect((entry as Record<string, unknown>)[name]).toBeDefined();
  });

  it("keeps the Team Calendar link exports beside them", () => {
    expect(typeof entry.buildTeamCalendarItemOpenHref).toBe("function");
    expect(typeof entry.parseTeamCalendarItemLinkId).toBe("function");
  });
});
