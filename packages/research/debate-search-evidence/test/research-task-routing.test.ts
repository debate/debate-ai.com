import { describe, expect, it } from "vite-plus/test";
import {
  buildContributorAvailabilityProfile,
  buildRoutingResult,
  buildRoutingSummaryText,
  buildTaskQueue,
  routeTasks,
  setAssignmentPriority,
  setTaskPriority,
  sortAssignmentsByPriority,
  sortTasksByPriority,
  type ContributorAvailability,
  type ResearchTask,
  type RoutedAssignment,
} from "../src/lib/research-task-routing";
import { buildTopicCoverageReport, type CoverageCardSummary, type TrackedArgument } from "../src/lib/topic-coverage";

const trackedArguments: TrackedArgument[] = [
  { argBlock: "Warming DA", category: "DA" },
  { argBlock: "States CP", category: "CP" },
  { argBlock: "Case NEG", category: "Case" },
];

const warmingCards: CoverageCardSummary[] = [
  { id: "warming-1", argBlock: "Warming DA", wordCount: 250 },
  { id: "warming-2", argBlock: "Warming DA", wordCount: 250 },
  { id: "warming-3", argBlock: "Warming DA", wordCount: 250 },
];

const statesCards: CoverageCardSummary[] = [{ id: "states-1", argBlock: "States CP", wordCount: 100 }];

describe("buildTaskQueue", () => {
  it("builds a task per under-covered argument, missing before thin, tagged with the required skill", () => {
    const report = buildTopicCoverageReport(trackedArguments, [...warmingCards, ...statesCards]);
    const queue = buildTaskQueue(report);

    expect(queue.map((task) => task.argBlock)).toEqual(["Case NEG", "States CP"]);
    expect(queue[0].level).toBe("missing");
    expect(queue[0].requiredSkill).toBe("intermediate");
    expect(queue[1].level).toBe("thin");
    expect(queue[1].requiredSkill).toBe("novice");
  });

  it("returns an empty queue once every tracked argument is covered", () => {
    const report = buildTopicCoverageReport([{ argBlock: "Warming DA" }], warmingCards);
    expect(buildTaskQueue(report)).toEqual([]);
  });
});

const missingTask: ResearchTask = {
  argBlock: "Case NEG",
  category: "Case",
  level: "missing",
  requiredSkill: "intermediate",
};

const thinTask: ResearchTask = {
  argBlock: "States CP",
  category: "CP",
  level: "thin",
  requiredSkill: "novice",
};

describe("routeTasks", () => {
  it("assigns a task only to a contributor who meets its required skill level", () => {
    const novice: ContributorAvailability = {
      contributorId: "novice-nick",
      skillLevel: "novice",
      activeTaskCount: 0,
      maxConcurrentTasks: 2,
    };
    const advanced: ContributorAvailability = {
      contributorId: "advanced-amy",
      skillLevel: "advanced",
      activeTaskCount: 0,
      maxConcurrentTasks: 2,
    };

    const result = routeTasks([missingTask], [novice, advanced]);
    expect(result.assignments).toEqual([{ task: missingTask, contributorId: "advanced-amy" }]);
    expect(result.unassignedTasks).toEqual([]);
  });

  it("routes to the least-loaded eligible contributor, tie-broken by contributorId", () => {
    const busy: ContributorAvailability = {
      contributorId: "busy-bob",
      skillLevel: "advanced",
      activeTaskCount: 3,
      maxConcurrentTasks: 5,
    };
    const free: ContributorAvailability = {
      contributorId: "free-fay",
      skillLevel: "advanced",
      activeTaskCount: 0,
      maxConcurrentTasks: 5,
    };

    const result = routeTasks([missingTask], [busy, free]);
    expect(result.assignments[0].contributorId).toBe("free-fay");
  });

  it("updates a contributor's load within the same routing call, spreading later tasks across the team", () => {
    const amy: ContributorAvailability = {
      contributorId: "amy",
      skillLevel: "advanced",
      activeTaskCount: 0,
      maxConcurrentTasks: 5,
    };
    const zed: ContributorAvailability = {
      contributorId: "zed",
      skillLevel: "advanced",
      activeTaskCount: 0,
      maxConcurrentTasks: 5,
    };

    const result = routeTasks([missingTask, thinTask], [amy, zed]);
    const assignedTo = result.assignments.map((assignment) => assignment.contributorId);
    expect(assignedTo).toEqual(["amy", "zed"]);
  });

  it("leaves a task unassigned when no contributor has spare capacity", () => {
    const full: ContributorAvailability = {
      contributorId: "full-frank",
      skillLevel: "advanced",
      activeTaskCount: 2,
      maxConcurrentTasks: 2,
    };

    const result = routeTasks([missingTask], [full]);
    expect(result.assignments).toEqual([]);
    expect(result.unassignedTasks).toEqual([missingTask]);
  });

  it("leaves a task unassigned when there are no contributors at all", () => {
    const result = routeTasks([missingTask], []);
    expect(result.unassignedTasks).toEqual([missingTask]);
  });

  it("returns an empty result for an empty task queue", () => {
    const someone: ContributorAvailability = {
      contributorId: "someone",
      skillLevel: "advanced",
      activeTaskCount: 0,
      maxConcurrentTasks: 2,
    };
    expect(routeTasks([], [someone])).toEqual({ assignments: [], unassignedTasks: [] });
  });
});

describe("buildRoutingResult", () => {
  it("builds the queue from a coverage report and routes it in one call", () => {
    const report = buildTopicCoverageReport(trackedArguments, [...warmingCards, ...statesCards]);
    const advanced: ContributorAvailability = {
      contributorId: "advanced-amy",
      skillLevel: "advanced",
      activeTaskCount: 0,
      maxConcurrentTasks: 5,
    };

    const result = buildRoutingResult(report, [advanced]);
    expect(result.assignments.map((assignment) => assignment.task.argBlock)).toEqual(["Case NEG", "States CP"]);
  });
});

describe("setAssignmentPriority", () => {
  const baseAssignment: RoutedAssignment = { task: missingTask, contributorId: "advanced-amy" };

  it("flags an assignment high priority", () => {
    expect(setAssignmentPriority(baseAssignment, "high")).toEqual({ ...baseAssignment, priority: "high" });
  });

  it("omits the priority key entirely when set back to normal", () => {
    const flagged: RoutedAssignment = { ...baseAssignment, priority: "high" };
    expect(setAssignmentPriority(flagged, "normal")).toEqual(baseAssignment);
    expect(setAssignmentPriority(flagged, "normal")).not.toHaveProperty("priority");
  });

  it("does not mutate the original assignment", () => {
    setAssignmentPriority(baseAssignment, "high");
    expect(baseAssignment).toEqual({ task: missingTask, contributorId: "advanced-amy" });
  });
});

describe("sortAssignmentsByPriority", () => {
  const alice: RoutedAssignment = { task: missingTask, contributorId: "alice" };
  const bob: RoutedAssignment = { task: thinTask, contributorId: "bob" };
  const carol: RoutedAssignment = { task: missingTask, contributorId: "carol", priority: "high" };

  it("sorts high-priority assignments ahead of normal ones", () => {
    expect(sortAssignmentsByPriority([alice, bob, carol])).toEqual([carol, alice, bob]);
  });

  it("preserves relative order within a priority tier (stable sort)", () => {
    const secondHigh: RoutedAssignment = { task: thinTask, contributorId: "dana", priority: "high" };
    expect(sortAssignmentsByPriority([alice, carol, bob, secondHigh])).toEqual([carol, secondHigh, alice, bob]);
  });

  it("returns an empty list unchanged", () => {
    expect(sortAssignmentsByPriority([])).toEqual([]);
  });

  it("leaves an all-normal-priority list in its original order", () => {
    expect(sortAssignmentsByPriority([alice, bob])).toEqual([alice, bob]);
  });
});

describe("setTaskPriority", () => {
  it("flags a still-unassigned task high priority", () => {
    expect(setTaskPriority(missingTask, "high")).toEqual({ ...missingTask, priority: "high" });
  });

  it("omits the priority key entirely when set back to normal", () => {
    const flagged: ResearchTask = { ...missingTask, priority: "high" };
    expect(setTaskPriority(flagged, "normal")).toEqual(missingTask);
    expect(setTaskPriority(flagged, "normal")).not.toHaveProperty("priority");
  });

  it("does not mutate the original task", () => {
    setTaskPriority(missingTask, "high");
    expect(missingTask).not.toHaveProperty("priority");
  });
});

describe("sortTasksByPriority", () => {
  const flaggedMissing: ResearchTask = { ...missingTask, priority: "high" };

  it("sorts high-priority tasks ahead of normal ones", () => {
    expect(sortTasksByPriority([missingTask, thinTask, flaggedMissing])).toEqual([
      flaggedMissing,
      missingTask,
      thinTask,
    ]);
  });

  it("preserves relative order within a priority tier (stable sort)", () => {
    const secondFlagged: ResearchTask = { ...thinTask, priority: "high" };
    expect(sortTasksByPriority([missingTask, flaggedMissing, thinTask, secondFlagged])).toEqual([
      flaggedMissing,
      secondFlagged,
      missingTask,
      thinTask,
    ]);
  });

  it("returns an empty list unchanged", () => {
    expect(sortTasksByPriority([])).toEqual([]);
  });

  it("leaves an all-normal-priority list in its original order", () => {
    expect(sortTasksByPriority([missingTask, thinTask])).toEqual([missingTask, thinTask]);
  });
});

describe("buildRoutingSummaryText", () => {
  it("renders one line per assignment plus an unassigned-count line", () => {
    const text = buildRoutingSummaryText({
      assignments: [{ task: missingTask, contributorId: "advanced-amy" }],
      unassignedTasks: [thinTask],
    });

    expect(text).toBe("advanced-amy: Case NEG (missing)\n1 task unassigned — no eligible contributor available");
  });

  it("omits the unassigned line when every task was routed", () => {
    const text = buildRoutingSummaryText({
      assignments: [{ task: missingTask, contributorId: "advanced-amy" }],
      unassignedTasks: [],
    });

    expect(text).toBe("advanced-amy: Case NEG (missing)");
  });

  it("renders an empty string when there is nothing to report", () => {
    expect(buildRoutingSummaryText({ assignments: [], unassignedTasks: [] })).toBe("");
  });
});

describe("buildContributorAvailabilityProfile", () => {
  it("builds a brand-new profile starting at activeTaskCount 0", () => {
    const profile = buildContributorAvailabilityProfile({
      contributorId: "dana",
      skillLevel: "intermediate",
      maxConcurrentTasks: 3,
    });

    expect(profile).toEqual({
      contributorId: "dana",
      skillLevel: "intermediate",
      maxConcurrentTasks: 3,
      activeTaskCount: 0,
    });
  });

  it("trims a padded contributor id", () => {
    const profile = buildContributorAvailabilityProfile({
      contributorId: "  dana  ",
      skillLevel: "novice",
      maxConcurrentTasks: 1,
    });

    expect(profile.contributorId).toBe("dana");
  });

  it("carries the existing profile's activeTaskCount over unchanged when editing the same contributor", () => {
    const existing: ContributorAvailability = {
      contributorId: "dana",
      skillLevel: "novice",
      activeTaskCount: 2,
      maxConcurrentTasks: 2,
    };

    const updated = buildContributorAvailabilityProfile(
      { contributorId: "dana", skillLevel: "advanced", maxConcurrentTasks: 5 },
      existing,
    );

    expect(updated).toEqual({
      contributorId: "dana",
      skillLevel: "advanced",
      maxConcurrentTasks: 5,
      activeTaskCount: 2,
    });
  });

  it("starts at activeTaskCount 0 when existing belongs to a different contributor", () => {
    const existing: ContributorAvailability = {
      contributorId: "elle",
      skillLevel: "advanced",
      activeTaskCount: 4,
      maxConcurrentTasks: 4,
    };

    const created = buildContributorAvailabilityProfile(
      { contributorId: "dana", skillLevel: "novice", maxConcurrentTasks: 1 },
      existing,
    );

    expect(created.activeTaskCount).toBe(0);
  });

  it("throws when the contributor id is blank", () => {
    expect(() =>
      buildContributorAvailabilityProfile({ contributorId: "   ", skillLevel: "novice", maxConcurrentTasks: 1 }),
    ).toThrow("Enter a contributor id.");
  });

  it("throws when maxConcurrentTasks is zero or negative", () => {
    expect(() =>
      buildContributorAvailabilityProfile({ contributorId: "dana", skillLevel: "novice", maxConcurrentTasks: 0 }),
    ).toThrow("Max concurrent tasks must be a whole number of at least 1.");
    expect(() =>
      buildContributorAvailabilityProfile({ contributorId: "dana", skillLevel: "novice", maxConcurrentTasks: -1 }),
    ).toThrow("Max concurrent tasks must be a whole number of at least 1.");
  });

  it("throws when maxConcurrentTasks is not a whole number", () => {
    expect(() =>
      buildContributorAvailabilityProfile({ contributorId: "dana", skillLevel: "novice", maxConcurrentTasks: 1.5 }),
    ).toThrow("Max concurrent tasks must be a whole number of at least 1.");
    expect(() =>
      buildContributorAvailabilityProfile({ contributorId: "dana", skillLevel: "novice", maxConcurrentTasks: NaN }),
    ).toThrow("Max concurrent tasks must be a whole number of at least 1.");
  });
});
