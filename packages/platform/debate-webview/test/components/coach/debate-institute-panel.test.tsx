/** @vitest-environment jsdom */
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { DebateInstitutePanel } from "../../../src/components/coach/DebateInstitutePanel";
import { allByText, bodyText, button, change, click, cleanup, flush, installDomShims, mount, selectOption } from "../../helpers/dom";

beforeAll(() => installDomShims());
beforeEach(() => {
  // The seeded sessions are scheduled for mid-January 2026; pin "now" just before.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-01-14T09:00:00"));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function openTab(label: string) {
  const tab = allByText(label, "[role=tab]")[0]!;
  act(() => {
    tab.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }));
  });
}

const input = (id: string) => document.querySelector<HTMLInputElement | HTMLTextAreaElement>(`#${id}`)!;
const loadMock = () => click(button("Load mock data"));
const stat = (label: string) => allByText(label, "p")[0]!.nextElementSibling!.textContent;

describe("DebateInstitutePanel empty by default", () => {
  it("shows zeros and a visible Load mock data button", () => {
    mount(<DebateInstitutePanel />);
    expect(stat("Total Students")).toBe("0");
    expect(stat("Upcoming Live Sessions")).toBe("0");
    expect(stat("Pending Assignments")).toBe("0");
    expect(stat("Upcoming Tournaments")).toBe("0");
    expect(button("Load mock data").disabled).toBe(false);
    expect(bodyText()).not.toContain("Clear mock data");
    expect(bodyText()).toContain("No upcoming sessions");
    expect(bodyText()).toContain("No pending assignments");
    expect(bodyText()).toContain("No upcoming tournaments");
    expect(bodyText()).not.toContain("Team Alpha");
    expect(bodyText()).not.toContain("Climate Change Aff Research");
  });

  it.each([
    ["Squads", "No squads yet"],
    ["Video Lessons", "No video lessons yet"],
    ["Assignments", "No research assignments yet"],
    ["Live Sessions", "No live sessions scheduled"],
    ["Tournaments", "No tournaments yet"],
  ])("shows an empty state in the %s tab", (tab, message) => {
    mount(<DebateInstitutePanel />);
    openTab(tab);
    expect(bodyText()).toContain(message);
    expect(document.querySelectorAll("h4")).toHaveLength(0);
  });

  it("has no squads to pick until one is created", async () => {
    mount(<DebateInstitutePanel />);
    openTab("Tournaments");
    click(button("New Tournament"));
    await flush();
    expect(bodyText()).toContain("Create a squad first");
    expect(allByText("Team Alpha", "button", document.querySelector("[role=dialog]")!)).toHaveLength(0);
  });
});

describe("DebateInstitutePanel mock data", () => {
  it("loads every kind of mock record and swaps the button for Clear mock data", () => {
    mount(<DebateInstitutePanel />);
    loadMock();
    expect(bodyText()).not.toContain("Load mock data");
    expect(button("Clear mock data").disabled).toBe(false);
    expect(stat("Total Students")).toBe("9");
    expect(stat("Upcoming Live Sessions")).toBe("4");
    expect(stat("Pending Assignments")).toBe("2");
    expect(stat("Upcoming Tournaments")).toBe("3");
    openTab("Squads");
    expect(bodyText()).toContain("Team Charlie");
    openTab("Video Lessons");
    expect(document.querySelectorAll("h4")).toHaveLength(6);
    openTab("Assignments");
    expect(document.querySelectorAll("h4")).toHaveLength(4);
    openTab("Live Sessions");
    expect(document.querySelectorAll("h4")).toHaveLength(4);
    openTab("Tournaments");
    expect(document.querySelectorAll("h4")).toHaveLength(3);
  });

  it("clears only the mock records and keeps what the user created", async () => {
    mount(<DebateInstitutePanel />);
    openTab("Squads");
    click(button("New Squad"));
    await flush();
    change(input("squad-name"), "My Squad");
    click(button("Create"));
    await flush();
    loadMock();
    expect(bodyText()).toContain("Team Alpha");
    click(button("Clear mock data"));
    expect(bodyText()).toContain("My Squad");
    expect(bodyText()).not.toContain("Team Alpha");
    expect(button("Load mock data").disabled).toBe(false);
    expect(stat("Upcoming Tournaments")).toBe("0");
  });

  it("offers the loaded mock squads when adding new records", async () => {
    mount(<DebateInstitutePanel />);
    loadMock();
    openTab("Tournaments");
    click(button("New Tournament"));
    await flush();
    const dialog = document.querySelector("[role=dialog]")!;
    for (const name of ["Team Alpha", "Team Bravo", "Team Charlie"]) expect(button(name, dialog).disabled).toBe(false);
  });
});

describe("DebateInstitutePanel overview", () => {
  it("summarises the seeded institute", () => {
    mount(<DebateInstitutePanel />);
    loadMock();
    expect(bodyText()).toContain("Debate Institute");
    expect(stat("Total Students")).toBe("9");
    expect(stat("Upcoming Live Sessions")).toBe("4");
    expect(stat("Pending Assignments")).toBe("2");
    expect(stat("Upcoming Tournaments")).toBe("3");
  });

  it("lists at most three upcoming sessions and the assignments still open", () => {
    mount(<DebateInstitutePanel />);
    loadMock();
    expect(bodyText()).toContain("Daily Lab Meeting - Team Alpha");
    expect(bodyText()).toContain("Daily Lab Meeting - Team Bravo");
    expect(bodyText()).not.toContain("Practice Round: Alpha vs Bravo");
    expect(bodyText()).toContain("Climate Change Aff Research");
    expect(bodyText()).not.toContain("K Answers File");
  });

  it("marks past sessions as recordings once their time has gone by", () => {
    vi.setSystemTime(new Date("2026-03-01T00:00:00"));
    mount(<DebateInstitutePanel />);
    loadMock();
    expect(stat("Upcoming Live Sessions")).toBe("0");
    expect(bodyText()).toContain("No upcoming sessions");
    openTab("Live Sessions");
    expect(allByText("View Recording", "a")).toHaveLength(4);
    expect(allByText("Join", "a")).toHaveLength(0);
  });
});

describe("DebateInstitutePanel tabs", () => {
  it("shows every squad with its members", () => {
    mount(<DebateInstitutePanel />);
    loadMock();
    openTab("Squads");
    expect(bodyText()).toContain("Team Alpha");
    expect(bodyText()).toContain("3 members");
    expect(bodyText()).toContain("Jordan");
  });

  it("shows lessons in day order and shows no completion badge for the coach", () => {
    mount(<DebateInstitutePanel />);
    loadMock();
    openTab("Video Lessons");
    const titles = [...document.querySelectorAll("h4")].map((h) => h.textContent);
    expect(titles[0]).toBe("Introduction to Policy Debate");
    expect(titles.at(-1)).toBe("Rebuttal Mastery");
    expect(bodyText()).toContain("Day 3");
    expect(bodyText()).not.toContain("Completed");
  });

  it("shows sessions with a Join link to the meeting", () => {
    mount(<DebateInstitutePanel />);
    loadMock();
    openTab("Live Sessions");
    const join = allByText("Join", "a")[0] as HTMLAnchorElement;
    expect(join.getAttribute("href")).toBe("https://meet.example.com/alpha");
    expect(join.getAttribute("target")).toBe("_blank");
    expect(join.getAttribute("rel")).toContain("noopener");
  });

  it("shows tournaments with their format and squads", () => {
    mount(<DebateInstitutePanel />);
    loadMock();
    openTab("Tournaments");
    expect(bodyText()).toContain("Camp Championship");
    expect(bodyText()).toContain("Policy (6 rounds + elims)");
    expect(bodyText()).toContain("2026-01-31");
  });
});

describe("DebateInstitutePanel creating things", () => {
  it("adds a squad only when it has a name, with no members yet", async () => {
    mount(<DebateInstitutePanel />);
    loadMock();
    openTab("Squads");
    click(button("New Squad"));
    await flush();
    expect(button("Create").disabled).toBe(true);
    change(input("squad-name"), "Team Delta");
    expect(button("Create").disabled).toBe(false);
    click(button("Create"));
    await flush();
    expect(bodyText()).toContain("Team Delta");
    expect(bodyText()).toContain("0 members");
  });

  it("cancels a dialog without adding anything", async () => {
    mount(<DebateInstitutePanel />);
    loadMock();
    openTab("Squads");
    click(button("New Squad"));
    await flush();
    change(input("squad-name"), "Never Added");
    click(button("Cancel"));
    await flush();
    expect(bodyText()).not.toContain("Never Added");
  });

  it("adds a lesson, sorted into its day, with the squad left blank when none is chosen", async () => {
    mount(<DebateInstitutePanel />);
    loadMock();
    openTab("Video Lessons");
    click(button("Add Lesson"));
    await flush();
    expect(button("Add Lesson", document.querySelector("[role=dialog]")!).disabled).toBe(true);
    change(input("lesson-title"), "Flowing Basics");
    change(input("lesson-description"), "How to flow a round");
    change(input("lesson-duration"), "30 min");
    change(input("lesson-day"), "1");
    click(button("Add Lesson", document.querySelector("[role=dialog]")!));
    await flush();
    const titles = [...document.querySelectorAll("h4")].map((h) => h.textContent);
    expect(titles).toContain("Flowing Basics");
    expect(titles.indexOf("Flowing Basics")).toBeLessThan(titles.indexOf("Affirmative Case Construction"));
    expect(bodyText()).toContain("30 min");
  });

  it("requires both a title and a squad for an assignment", async () => {
    mount(<DebateInstitutePanel />);
    loadMock();
    openTab("Assignments");
    click(button("Add Assignment"));
    await flush();
    const dialog = () => document.querySelector("[role=dialog]")!;
    change(input("assignment-title"), "Case neg blocks");
    expect(button("Add Assignment", dialog()).disabled).toBe(true);
    selectOption(input("assignment-squad"), "Team Bravo");
    await flush();
    expect(button("Add Assignment", dialog()).disabled).toBe(false);
    change(input("assignment-due"), "2026-02-01");
    click(button("Add Assignment", dialog()));
    await flush();
    expect(bodyText()).toContain("Case neg blocks");
    expect(bodyText()).toContain("Due: 2026-02-01");
    expect(stat("Pending Assignments")).toBe("3");
  });

  it("schedules a session once it has a title, a time and a meeting link", async () => {
    mount(<DebateInstitutePanel />);
    loadMock();
    openTab("Live Sessions");
    click(button("Schedule Session"));
    await flush();
    const dialog = () => document.querySelector("[role=dialog]")!;
    expect(button("Schedule", dialog()).disabled).toBe(true);
    change(input("session-title"), "Evening review");
    change(input("session-date"), "2026-01-20T18:00");
    expect(button("Schedule", dialog()).disabled).toBe(true);
    change(input("session-url"), "https://meet.example.com/evening");
    expect(button("Schedule", dialog()).disabled).toBe(false);
    click(button("Schedule", dialog()));
    await flush();
    expect(bodyText()).toContain("Evening review");
    expect(bodyText()).toContain("Host: Coach");
    expect(stat("Upcoming Live Sessions")).toBe("5");
  });

  it("creates a tournament from a name, a date and at least one squad", async () => {
    mount(<DebateInstitutePanel />);
    loadMock();
    openTab("Tournaments");
    click(button("New Tournament"));
    await flush();
    const dialog = () => document.querySelector("[role=dialog]")!;
    change(input("tournament-name"), "Final Scrimmage");
    change(input("tournament-date"), "2026-02-14");
    expect(button("Create Tournament", dialog()).disabled).toBe(true);
    click(button("Team Alpha", dialog()));
    click(button("Team Charlie", dialog()));
    click(button("Team Charlie", dialog()));
    expect(button("Create Tournament", dialog()).disabled).toBe(false);
    click(button("Create Tournament", dialog()));
    await flush();
    expect(bodyText()).toContain("Final Scrimmage");
    expect(bodyText()).toContain("Policy (4 rounds)");
    expect(stat("Upcoming Tournaments")).toBe("4");
  });
});
