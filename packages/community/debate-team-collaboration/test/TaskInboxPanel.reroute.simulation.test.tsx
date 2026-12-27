// @vitest-environment jsdom
/**
 * @fileoverview Simulates a team working through one topic's Task Inbox and
 * routing the topic again partway, on the real stores with mock data.
 */
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";
import { deleteTrackedArgument, saveTrackedArgument } from "@debate-ai/research-evidence/src/state/trackedArguments";
import { saveEvidenceLibraryEntry } from "@debate-ai/research-evidence/src/state/evidenceLibraryEntries";
import { TaskInboxPanel } from "../src/panels/TaskInboxPanel";
import { getContributorAvailability, saveContributorAvailability } from "../src/state/contributorAvailability";
import { listPendingTaskVerifications } from "../src/state/pendingTaskVerifications";
import { listCompletedTaskHistory } from "../src/state/researchProgress";
import { getRoutedTaskQueue } from "../src/state/routedTaskQueues";
import { button } from "./helpers/dom";
import { click, mount, type, type Mounted } from "./helpers/mount";

let view: Mounted;
const text = () => view.container.textContent ?? "";
const status = () => view.container.querySelector('[role="status"]')?.textContent;
const field = (label: string) => view.container.querySelector(`input[aria-label="${label}"]`) as HTMLInputElement;
const route = () => click(button(view.container, "Energy"));
/** Who holds each block of "Energy" right now. */
const holders = () =>
  Object.fromEntries(getRoutedTaskQueue("Energy")!.result.assignments.map((a) => [a.task.argBlock, a.contributorId]));
const load = (id: string) => getContributorAvailability(id)?.activeTaskCount;

async function reassign(argBlock: string, to: string) {
  const input = field(`Reassign ${argBlock} to`);
  await type(input, to);
  await click(button(input.parentElement!, "Reassign"));
}

beforeEach(async () => {
  localStorage.clear();
  for (const argBlock of ["Solvency", "Grid DA"]) {
    saveTrackedArgument({ id: argBlock, topic: "Energy", argBlock, category: "Case" });
  }
  saveContributorAvailability({ contributorId: "alice", skillLevel: "advanced", activeTaskCount: 0, maxConcurrentTasks: 2 });
  view = await mount(createElement(TaskInboxPanel));
});

afterEach(async () => {
  await view.unmount();
});

describe("routing a topic that is already routed", () => {
  it("keeps everyone's tasks and doesn't count them twice", async () => {
    await route();
    expect(status()).toBe('Routed 2 new tasks for "Energy".');
    expect(holders()).toEqual({ Solvency: "alice", "Grid DA": "alice" });

    await route();
    await route();
    expect(holders()).toEqual({ Solvency: "alice", "Grid DA": "alice" });
    expect(load("alice")).toBe(2);
    expect(text()).toContain("2 / 2 tasks");
    expect(text()).not.toContain("unassigned — no eligible contributor available");
    expect(status()).toBe('No new tasks to route for "Energy".');
  });

  it("keeps a coach's reassignment and priority flag, and routes only the new gap", async () => {
    await route();
    await reassign("Solvency", "bob");
    await click(button(field("Reassign Solvency to").parentElement!, "Flag high priority"));

    saveTrackedArgument({ id: "States CP", topic: "Energy", argBlock: "States CP", category: "CP" });
    await route();

    expect(holders()).toEqual({ Solvency: "bob", "Grid DA": "alice", "States CP": "alice" });
    expect(getRoutedTaskQueue("Energy")!.result.assignments.find((a) => a.contributorId === "bob")?.priority).toBe("high");
    expect(status()).toBe('Routed 1 new task for "Energy".');
  });

  it("doesn't hand out a task that is waiting to be verified", async () => {
    await route();
    await click(button(field("Reassign Solvency to").parentElement!, "Mark done"));
    await route();

    expect(holders()).toEqual({ "Grid DA": "alice" });
    expect(getRoutedTaskQueue("Energy")!.result.unassignedTasks).toEqual([]);
    expect(text()).toContain("1 / 2 tasks");
    expect(listPendingTaskVerifications()).toHaveLength(1);

    await type(view.container.querySelector('input[placeholder="Verifier id"]') as HTMLInputElement, "erin");
    await click(button(view.container, "Verify"));
    expect(listPendingTaskVerifications()).toEqual([]);
    expect(listCompletedTaskHistory()).toHaveLength(1);
  });

  it("releases a task whose argument was taken off the checklist", async () => {
    await route();
    deleteTrackedArgument("Grid DA");
    await route();
    expect(holders()).toEqual({ Solvency: "alice" });
    expect(load("alice")).toBe(1);
    expect(status()).toBe('No new tasks to route for "Energy". Removed 1 task no longer on its checklist.');
  });

  it("keeps a flag set on an unassigned task once someone can take it", async () => {
    saveContributorAvailability({ contributorId: "alice", skillLevel: "advanced", activeTaskCount: 0, maxConcurrentTasks: 1 });
    await route();
    const [waiting] = getRoutedTaskQueue("Energy")!.result.unassignedTasks;
    await click(button(field(`Assign ${waiting.argBlock} to`).parentElement!, "Flag high priority"));
    await route();
    expect(getRoutedTaskQueue("Energy")!.result.unassignedTasks[0].priority).toBe("high");

    saveContributorAvailability({ contributorId: "bob", skillLevel: "advanced", activeTaskCount: 0, maxConcurrentTasks: 1 });
    await route();
    expect(getRoutedTaskQueue("Energy")!.result.assignments[1]).toEqual({
      task: expect.not.objectContaining({ priority: "high" }),
      contributorId: "bob",
      priority: "high",
    });
  });

  it("lets the assignee mark a task done after its argument became covered", async () => {
    await route();
    for (const id of ["c1", "c2", "c3"]) {
      saveEvidenceLibraryEntry({
        id, kind: "card", topic: "Energy", caseArea: "Case", tags: [], text: "body", cite: "Smith 24",
        argBlock: "Solvency", wordCount: 300,
      });
    }
    await route();
    expect(holders()).toEqual({ Solvency: "alice", "Grid DA": "alice" });
    await click(button(field("Reassign Solvency to").parentElement!, "Mark done"));
    expect(listPendingTaskVerifications()).toHaveLength(1);
  });

  it("frees a contributor an earlier version left counted as full", async () => {
    saveContributorAvailability({ contributorId: "alice", skillLevel: "advanced", activeTaskCount: 2, maxConcurrentTasks: 2 });
    await route();
    expect(holders()).toEqual({ Solvency: "alice", "Grid DA": "alice" });
    expect(load("alice")).toBe(2);
    expect(text()).toContain("2 / 2 tasks");
  });

  it("says when tasks have nobody to take them", async () => {
    saveContributorAvailability({ contributorId: "alice", skillLevel: "advanced", activeTaskCount: 0, maxConcurrentTasks: 1 });
    await route();
    expect(status()).toBe('Routed 1 new task for "Energy". 1 task has no available contributor.');
  });
});
