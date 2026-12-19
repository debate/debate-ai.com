/** @vitest-environment jsdom */
/**
 * @fileoverview One challenge card: how it names the people in it, status,
 * judge and time lines, the room code with its copy button, and its buttons.
 */
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { ChallengeCard, formatProposedTime } from "../../src/practice-partners/ui/ChallengeCard";
import { ANONYMOUS_PRACTICE_PERSON } from "../../src/practice-partners/types";
import { bodyText, button, cleanup, click, flush, mount } from "../helpers/panel-dom";
import { ME, challenge, person } from "../helpers/practice-partners-fixtures";

const render = (c: ReturnType<typeof challenge>, onAction = vi.fn().mockResolvedValue(undefined), judgeVolunteer = false) =>
  mount(
    <ul>
      <ChallengeCard challenge={c} viewerId="me" viewerIsJudgeVolunteer={judgeVolunteer} onAction={onAction} />
    </ul>,
  );

describe("formatProposedTime", () => {
  it("formats a Unix-seconds time in the reader's locale", () => {
    const text = formatProposedTime(1_900_000_000);
    expect(text).toContain(new Date(1_900_000_000_000).toLocaleString(undefined, { weekday: "short" }));
    expect(text).toMatch(/\d/);
  });
});

describe("ChallengeCard", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("names the other debater, or 'your practice match' while they are anonymous", () => {
    render(challenge({ id: "a", challenger: ME, opponent: person("bob", "Bob") }));
    expect(bodyText()).toContain("You challenged Bob");
    cleanup();
    render(challenge({ id: "a", challenger: ME, opponent: ANONYMOUS_PRACTICE_PERSON }));
    expect(bodyText()).toContain("You challenged your practice match");
    cleanup();
    render(challenge({ id: "a", challenger: ANONYMOUS_PRACTICE_PERSON, opponent: ME }));
    expect(bodyText()).toContain("A practice match challenged you");
    cleanup();
    render(challenge({ id: "a", challenger: person("al", "Alice"), opponent: person("bob", "Bob") }));
    expect(bodyText()).toContain("Alice vs Bob");
  });

  it("shows status, format, topic, message, time and judge lines", () => {
    render(
      challenge({
        id: "a",
        status: "pending",
        challenger: ME,
        opponent: person("bob", "Bob"),
        format: "ld",
        topic: "Resolved: Q",
        message: "Aff please",
        judge: person("jen", "Jen"),
        judgeStatus: "invited",
        proposedAt: 1_900_000_000,
      }),
    );
    const text = bodyText();
    expect(text).toContain("Waiting for an answer");
    expect(text).toContain("Lincoln-Douglas");
    expect(text).toContain("Resolved: Q");
    expect(text).toContain("Aff please");
    expect(text).toContain("Jen (invited)");
    expect(text).toContain(formatProposedTime(1_900_000_000));
    expect(text).not.toContain("Time to be arranged");
    expect(document.querySelector("li")!.className).not.toContain("opacity-70");
  });

  it("shows 'No judge yet', 'Time to be arranged', and 'You' when the viewer judges", () => {
    render(challenge({ id: "a", challenger: ME, opponent: person("bob", "Bob") }));
    expect(bodyText()).toContain("No judge yet");
    expect(bodyText()).toContain("Time to be arranged");
    cleanup();
    render(
      challenge({
        id: "a",
        status: "accepted",
        challenger: person("al", "Alice"),
        opponent: person("bob", "Bob"),
        judge: ME,
        judgeStatus: "confirmed",
      }),
    );
    expect(bodyText()).toContain("You");
    expect(bodyText()).not.toContain("(invited)");
  });

  it("dims a closed challenge and offers no buttons", () => {
    for (const status of ["declined", "cancelled"] as const) {
      render(challenge({ id: "a", status }));
      expect(document.querySelector("li")!.className).toContain("opacity-70");
      expect(document.querySelectorAll("button")).toHaveLength(0);
      expect(bodyText()).toContain(status === "declined" ? "Declined" : "Called off");
      cleanup();
    }
  });

  it("shows the room code for an accepted round and copies it", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    render(challenge({ id: "a", status: "accepted", roomId: "practice-abcd1234", challenger: ME, opponent: person("bob", "Bob") }));
    expect(document.querySelector("code")?.textContent).toBe("practice-abcd1234");
    expect(document.querySelector('a[href="/debate"]')?.textContent).toContain("Open round workspace");
    expect(bodyText()).toContain("Everyone joins the same room");

    click(button("Copy"));
    await flush(1);
    expect(writeText).toHaveBeenCalledWith("practice-abcd1234");
    expect(bodyText()).toContain("Copied");
  });

  it("ignores a blocked clipboard", async () => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: vi.fn().mockRejectedValue(new Error("denied")) },
      configurable: true,
    });
    render(challenge({ id: "a", status: "accepted", challenger: ME, opponent: person("bob", "Bob") }));
    click(button("Copy"));
    await flush(1);
    expect(button("Copy")).toBeTruthy();
    expect(bodyText()).not.toContain("Copied");
  });

  it("does not show a room code before acceptance", () => {
    render(challenge({ id: "a", status: "pending", challenger: ME, opponent: person("bob", "Bob") }));
    expect(document.querySelector("code")).toBeNull();
  });

  it("offers the actions the rules allow, primary ones filled, and runs one", async () => {
    const onAction = vi.fn().mockResolvedValue(undefined);
    render(challenge({ id: "c1" }), onAction);
    const accept = button("Accept");
    expect(accept.className).toContain("bg-primary");
    expect(button("Decline").className).not.toContain("bg-primary text-primary-foreground");
    click(accept);
    await flush(1);
    expect(onAction).toHaveBeenCalledWith("c1", "accept");
  });

  it("disables every button and shows a spinner while an action is running, then re-enables", async () => {
    let finish!: () => void;
    const onAction = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    render(challenge({ id: "c1" }), onAction);
    click(button("Accept"));
    expect(button("Accept").disabled).toBe(true);
    expect(button("Decline").disabled).toBe(true);
    expect(button("Accept").querySelector("svg.animate-spin")).not.toBeNull();
    finish();
    await flush(1);
    expect(button("Accept").disabled).toBe(false);
    expect(button("Accept").querySelector("svg.animate-spin")).toBeNull();
  });

  it("shows the error from a refused action, and a fallback for a non-Error", async () => {
    const onAction = vi.fn().mockRejectedValueOnce(new Error("Too late.")).mockRejectedValueOnce("odd");
    render(challenge({ id: "c1" }), onAction);
    click(button("Accept"));
    await flush(1);
    expect(document.querySelector('[role="alert"]')?.textContent).toBe("Too late.");
    click(button("Accept"));
    await flush(1);
    expect(document.querySelector('[role="alert"]')?.textContent).toBe("Could not update that challenge.");
  });

  it("offers the right buttons to a judge, an invited judge and a volunteer", () => {
    render(
      challenge({ id: "c", status: "accepted", challenger: person("al"), opponent: person("bob"), judge: ME, judgeStatus: "invited" }),
    );
    expect([...document.querySelectorAll("button")].map((b) => b.textContent).filter((t) => t !== "Copy")).toEqual([
      "I'll judge",
      "Can't judge",
    ]);
    cleanup();
    render(
      challenge({ id: "c", status: "accepted", challenger: person("al"), opponent: person("bob") }),
      vi.fn(),
      true,
    );
    expect(button("Judge this round")).toBeTruthy();
  });
});
