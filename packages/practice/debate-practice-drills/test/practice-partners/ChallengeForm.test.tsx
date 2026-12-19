/** @vitest-environment jsdom */
/**
 * @fileoverview The practice-request form: format ordering by what both
 * debaters list, the empty-topic guard, the payload it submits and the
 * error path.
 */
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { ChallengeForm, localInputToSeconds } from "../../src/practice-partners/ui/ChallengeForm";
import { bodyText, button, change, cleanup, mount, submit } from "../helpers/panel-dom";

const target = (formats: ("pf" | "ld" | "policy")[]) => ({ key: "t", label: "your match", formats });

const optGroups = () =>
  [...document.querySelectorAll("optgroup")].map((group) => ({
    label: group.getAttribute("label"),
    options: [...group.querySelectorAll("option")].map((o) => o.value),
  }));

describe("localInputToSeconds", () => {
  it("is null for empty or unparseable input", () => {
    expect(localInputToSeconds("")).toBeNull();
    expect(localInputToSeconds("not a date")).toBeNull();
  });

  it("reads a datetime-local value as the reader's local time, in whole seconds", () => {
    const value = "2030-05-04T19:30";
    expect(localInputToSeconds(value)).toBe(Math.floor(new Date(2030, 4, 4, 19, 30).getTime() / 1000));
  });
});

describe("ChallengeForm", () => {
  afterEach(cleanup);

  it("leads the format list with shared formats, then the opponent's, then the rest", () => {
    mount(<ChallengeForm opponent={target(["pf", "ld"])} viewerFormats={["pf"]} onSubmit={vi.fn()} onCancel={vi.fn()} />);
    const groups = optGroups();
    expect(groups.map((g) => g.label)).toEqual(["You both debate", "Only your match debates", "Other formats", ]);
    expect(groups[0]!.options).toEqual(["pf"]);
    expect(groups[1]!.options).toEqual(["ld"]);
    expect(groups[2]!.options).toEqual(["policy", "parli", "worlds", "congress"]);
    expect((document.querySelector("#challenge-t-format") as HTMLSelectElement).value).toBe("pf");
  });

  it("defaults to the opponent's format when nothing is shared, and to the first format when they list none", () => {
    mount(<ChallengeForm opponent={target(["ld"])} viewerFormats={["pf"]} onSubmit={vi.fn()} onCancel={vi.fn()} />);
    expect(optGroups().map((g) => g.label)).toEqual(["Only your match debates", "Other formats"]);
    expect((document.querySelector("#challenge-t-format") as HTMLSelectElement).value).toBe("ld");
    cleanup();
    mount(<ChallengeForm opponent={target([])} viewerFormats={[]} onSubmit={vi.fn()} onCancel={vi.fn()} />);
    expect(optGroups().map((g) => g.label)).toEqual(["Other formats"]);
    expect((document.querySelector("#challenge-t-format") as HTMLSelectElement).value).toBe("pf");
  });

  it("does not submit without a resolution, and keeps the button disabled", () => {
    const onSubmit = vi.fn();
    mount(<ChallengeForm opponent={target(["pf"])} viewerFormats={[]} onSubmit={onSubmit} onCancel={vi.fn()} />);
    expect(button("Send request").disabled).toBe(true);
    change(document.querySelector("#challenge-t-topic")!, "   ");
    submit(document.querySelector("form")!);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("submits the trimmed fields, chosen format and proposed time", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    mount(<ChallengeForm opponent={target(["pf"])} viewerFormats={["pf"]} onSubmit={onSubmit} onCancel={vi.fn()} />);
    change(document.querySelector("#challenge-t-format")!, "policy");
    change(document.querySelector("#challenge-t-when")!, "2030-05-04T19:30");
    change(document.querySelector("#challenge-t-topic")!, " Resolved: Y ");
    change(document.querySelector("#challenge-t-message")!, " aff please ");
    submit(document.querySelector("form")!);
    await vi.waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit).toHaveBeenCalledWith({
      format: "policy",
      topic: "Resolved: Y",
      message: "aff please",
      proposedAt: Math.floor(new Date(2030, 4, 4, 19, 30).getTime() / 1000),
    });
  });

  it("shows the rejection and lets the debater try again", async () => {
    const onSubmit = vi.fn().mockRejectedValueOnce(new Error("Too many pending.")).mockRejectedValueOnce("weird");
    mount(<ChallengeForm opponent={target(["pf"])} viewerFormats={[]} onSubmit={onSubmit} onCancel={vi.fn()} />);
    change(document.querySelector("#challenge-t-topic")!, "open");
    submit(document.querySelector("form")!);
    await vi.waitFor(() => expect(document.querySelector('[role="alert"]')?.textContent).toBe("Too many pending."));
    expect(button("Send request").disabled).toBe(false);

    submit(document.querySelector("form")!);
    await vi.waitFor(() => expect(bodyText()).toContain("Could not send your challenge."));
  });

  it("calls onCancel", () => {
    const onCancel = vi.fn();
    mount(<ChallengeForm opponent={target(["pf"])} viewerFormats={[]} onSubmit={vi.fn()} onCancel={onCancel} />);
    button("Cancel").click();
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
