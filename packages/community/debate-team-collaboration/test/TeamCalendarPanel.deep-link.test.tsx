// @vitest-environment jsdom
/**
 * @fileoverview `?calendarItem=` deep links into the Team Calendar — the link
 * Settings → Saved data → **Team Calendar** → **Manage** uses
 * (`buildTeamCalendarItemOpenHref`). The named entry's group, month, day and
 * kind tab are selected, its card is outlined, marked `aria-current` and
 * scrolled into view once (also when it only arrives with the account's
 * tool-record pull); an entry, or a group, that isn't on this device shows a
 * note instead.
 */

import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import {
  beginToolRecordPull,
  markToolRecordCollectionPulled,
  resetToolRecordPull,
} from "@debate-ai/research-evidence/src/account-sync/tool-record-pull-state";

import { TeamCalendarPanel } from "../src/panels/TeamCalendarPanel";
import { formatMonthLabel, type TeamCalendarItem } from "../src/lib/team-calendar";
import {
  TEAM_CALENDAR_ITEM_ID_MAX,
  TEAM_CALENDAR_ITEM_LINK_PARAM,
  TEAM_CALENDAR_PAGE_HREF,
  buildTeamCalendarItemOpenHref,
  parseTeamCalendarItemLinkId,
} from "../src/state/teamCalendarLinks";
import * as entry from "../src";
import { mount, type Mounted } from "./helpers/mount";

const nav = vi.hoisted(() => ({ params: new URLSearchParams() }));
vi.mock("next/navigation", () => ({ useSearchParams: () => nav.params }));

const GROUPS = [
  { id: "g1", name: "Novices", memberIds: ["alice", "bob"] },
  { id: "g2", name: "Varsity", memberIds: ["carol", "dan"] },
];

const item = (id: string, title: string, overrides: Partial<TeamCalendarItem> = {}): TeamCalendarItem => ({
  id,
  groupId: "g1",
  kind: "task",
  title,
  date: "2031-03-14",
  assigneeIds: ["alice"],
  completedBy: [],
  createdAt: 1,
  ...overrides,
});

let view: Mounted | undefined;
const scrolled: Element[] = [];

async function open(search: string, items: TeamCalendarItem[], groups = GROUPS) {
  localStorage.setItem("coachingPrograms", JSON.stringify(groups));
  localStorage.setItem("teamCalendarItems", JSON.stringify(items));
  nav.params = new URLSearchParams(search);
  view = await mount(<TeamCalendarPanel />);
}

/** The agenda card whose title is `title`, if it is shown. */
const card = (title: string) =>
  [...document.querySelectorAll("li.rounded-2xl")].find((el) => el.querySelector("p")?.textContent === title) ?? null;

const linkNote = () =>
  [...document.querySelectorAll('[role="status"]')].find((el) => el.textContent?.includes("linked")) ?? null;

const selectedGroup = () => (document.querySelector("#team-calendar-group") as HTMLSelectElement).value;
const selectedTab = () => document.querySelector('[role="tab"][aria-selected="true"]')?.textContent ?? "";

beforeEach(() => {
  localStorage.clear();
  resetToolRecordPull();
  scrolled.length = 0;
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled.push(this);
  };
});

afterEach(async () => {
  await view?.unmount();
  view = undefined;
  resetToolRecordPull();
  localStorage.clear();
});

describe("team calendar entry links", () => {
  it("builds the Calendar tab link with the entry id encoded", () => {
    expect(TEAM_CALENDAR_ITEM_LINK_PARAM).toBe("calendarItem");
    expect(TEAM_CALENDAR_PAGE_HREF).toBe("/research?section=calendar");
    expect(buildTeamCalendarItemOpenHref("cal-1")).toBe("/research?section=calendar&calendarItem=cal-1");
    expect(buildTeamCalendarItemOpenHref("a b&c#d")).toBe("/research?section=calendar&calendarItem=a%20b%26c%23d");
  });

  it("accepts a trimmed, bounded id without control characters", () => {
    expect(parseTeamCalendarItemLinkId(" cal-1 ")).toBe("cal-1");
    const longest = "x".repeat(TEAM_CALENDAR_ITEM_ID_MAX);
    expect(parseTeamCalendarItemLinkId(longest)).toBe(longest);
    for (const value of [undefined, null, 42, {}, "", "   ", "a\nb", "a\u007fb", `${longest}x`]) {
      expect(parseTeamCalendarItemLinkId(value), JSON.stringify(value) ?? "undefined").toBeNull();
    }
  });

  it("is exported from the package entry", () => {
    expect(entry.buildTeamCalendarItemOpenHref).toBe(buildTeamCalendarItemOpenHref);
    expect(entry.parseTeamCalendarItemLinkId).toBe(parseTeamCalendarItemLinkId);
    expect(entry.TEAM_CALENDAR_ITEM_LINK_PARAM).toBe(TEAM_CALENDAR_ITEM_LINK_PARAM);
  });
});

describe("TeamCalendarPanel ?calendarItem= deep link", () => {
  it("opens the entry's group, month, day and tab, and outlines only that card", async () => {
    await open("section=calendar&calendarItem=c2", [
      item("c1", "Same day task", { groupId: "g2", date: "2031-03-14" }),
      item("c2", "Varsity scrimmage", {
        groupId: "g2",
        kind: "tournament",
        date: "2031-03-14",
        assigneeIds: ["carol", "dan"],
        tournament: { format: "PF", rounds: 1 },
      }),
      item("c3", "Novice task"),
    ]);
    expect(selectedGroup()).toBe("g2");
    expect(document.body.textContent).toContain(formatMonthLabel(2031, 2));
    expect(selectedTab()).toContain("Tournaments");
    const linked = card("Varsity scrimmage")!;
    expect(linked.getAttribute("aria-current")).toBe("true");
    expect(linked.hasAttribute("data-linked")).toBe(true);
    expect(linked.className).toContain("ring-2");
    expect(scrolled).toEqual([linked]);
    expect(card("Same day task")).toBeNull(); // on the Tasks tab, not shown
    expect(linkNote()).toBeNull();
  });

  it("leaves other cards on the same tab unmarked", async () => {
    await open("calendarItem=c2", [item("c1", "First"), item("c2", "Second")]);
    expect(card("Second")!.getAttribute("aria-current")).toBe("true");
    const other = card("First")!;
    expect(other.hasAttribute("aria-current")).toBe(false);
    expect(other.className).not.toContain("ring-2");
  });

  it("decodes an id with symbols and ignores surrounding blanks", async () => {
    await open(`calendarItem=${encodeURIComponent(" a b&c ")}`, [item("a b&c", "Symbols")]);
    expect(card("Symbols")!.getAttribute("aria-current")).toBe("true");
  });

  it("says so when the entry isn't on this device and the account wasn't checked", async () => {
    await open("calendarItem=missing", [item("c1", "First")]);
    expect(linkNote()?.textContent).toContain("isn't on this device, and your account couldn't be checked");
    expect(document.querySelector('[aria-current="true"]')).toBeNull();
    expect(scrolled).toEqual([]);
  });

  it("says so when the entry's coaching group isn't on this device", async () => {
    await open("calendarItem=c1", [item("c1", "Orphan", { groupId: "gone" })]);
    expect(linkNote()?.textContent).toContain('"Orphan" belongs to a coaching group that isn\'t on this device');
    expect(selectedGroup()).toBe("g1");
    expect(scrolled).toEqual([]);
  });

  it("waits for the account pull, then opens an entry that arrives with it", async () => {
    beginToolRecordPull();
    await open("calendarItem=c9", [item("c1", "First")]);
    expect(linkNote()?.textContent).toContain("Looking for the linked calendar entry");
    expect(scrolled).toEqual([]);

    await act(async () => {
      const merged = JSON.stringify([item("c1", "First"), item("c9", "From the account", { kind: "assignment" })]);
      localStorage.setItem("teamCalendarItems", merged);
      window.dispatchEvent(new StorageEvent("storage", { key: "teamCalendarItems", newValue: merged }));
      markToolRecordCollectionPulled("teamCalendarItems", true);
    });

    expect(selectedTab()).toContain("Assignments");
    const linked = card("From the account")!;
    expect(linked.getAttribute("aria-current")).toBe("true");
    expect(scrolled).toEqual([linked]);
    expect(linkNote()).toBeNull();
  });

  it("says the account was checked when the pull finished without the entry", async () => {
    beginToolRecordPull();
    await open("calendarItem=gone", [item("c1", "First")]);
    await act(async () => {
      markToolRecordCollectionPulled("teamCalendarItems", true);
    });
    expect(linkNote()?.textContent).toContain("isn't on this device or in your account");
  });

  it("does nothing without the param", async () => {
    await open("section=calendar", [item("c1", "First")]);
    expect(document.querySelector('[aria-current="true"]')).toBeNull();
    expect(linkNote()).toBeNull();
    expect(scrolled).toEqual([]);
  });
});
