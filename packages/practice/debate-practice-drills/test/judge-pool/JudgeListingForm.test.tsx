/** @vitest-environment jsdom */
/**
 * @fileoverview The judge listing form: weekend and state pickers with their
 * caps, role toggles, philosophy, and the save / error / cancel flow.
 */
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { JudgeListingForm, WeekendPicker } from "../../src/judge-pool/ui/JudgeListingForm";
import { DEFAULT_JUDGE_LISTING, type JudgeListingInput } from "../../src/judge-pool/types";
import { bodyText, button, change, cleanup, click, mount, submit } from "../helpers/panel-dom";

const TODAY = "2026-10-12";

const sw = (title: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('[role="switch"]')].find((el) => el.textContent?.includes(title))!;
const boxes = () => [...document.querySelectorAll<HTMLButtonElement>('[role="checkbox"]')];
const chips = () =>
  [...document.querySelectorAll('[aria-label^="Remove"]')].map((el) => el.parentElement!.textContent);
const stateSelect = () => document.querySelector("#judge-states") as HTMLSelectElement;
const formatChip = (label: string) =>
  [...document.querySelectorAll('[role="group"][aria-label="Formats you judge"] button')].find(
    (b) => b.textContent?.trim() === label,
  ) as HTMLButtonElement;

describe("WeekendPicker", () => {
  afterEach(cleanup);

  it("describes weekends by major, championship season, or an empty calendar slot", () => {
    mount(<WeekendPicker selected={[]} onChange={vi.fn()} today={TODAY} />);
    const rows = boxes().map((box) => box.textContent!);
    expect(rows[0]).toContain("Heart of Texas (LD/CX), Big Bronx (PF), Minnesota College Invitational (NDT)");
    expect(rows.some((text) => text.includes("No majors on the calendar"))).toBe(true);
    expect(rows.some((text) => text.includes("Championship season"))).toBe(true);
  });

  it("says so when every weekend has passed", () => {
    mount(<WeekendPicker selected={[]} onChange={vi.fn()} today="2027-07-01" />);
    expect(bodyText()).toContain("The season's weekends have all passed.");
    expect(boxes()).toHaveLength(0);
  });

  it("reports selection changes in calendar order, and clears a selected one", () => {
    const onChange = vi.fn();
    mount(<WeekendPicker selected={["2026-10-24"]} onChange={onChange} today={TODAY} />);
    const first = boxes().find((box) => box.textContent?.includes("Oct 17–18"))!;
    click(first);
    expect(onChange).toHaveBeenLastCalledWith(["2026-10-17", "2026-10-24"]);
    click(boxes().find((box) => box.getAttribute("aria-checked") === "true")!);
    expect(onChange).toHaveBeenLastCalledWith([]);
  });

  it("defaults 'today' to the real day", () => {
    mount(<WeekendPicker selected={[]} onChange={vi.fn()} />);
    expect(document.querySelector('[role="group"][aria-label="Weekends you can judge"]')).not.toBeNull();
  });
});

describe("JudgeListingForm", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-10-12T12:00:00Z"));
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  function Harness({ onSave }: { onSave: (listing: JudgeListingInput) => Promise<void> }) {
    const [count, setCount] = useState(0);
    return (
      <>
        <JudgeListingForm initial={null} onSave={async (l) => (setCount(count + 1), onSave(l))} />
        <span data-testid="saves">{count}</span>
      </>
    );
  }

  it("starts from the defaults: listed, not travelling, nothing picked", () => {
    mount(<JudgeListingForm initial={null} onSave={vi.fn()} />);
    expect(sw("List me for hire").getAttribute("aria-checked")).toBe("true");
    expect(sw("Able to travel").getAttribute("aria-checked")).toBe("false");
    expect(bodyText()).toContain("Weekends you can judge (0 of 3)");
    expect(stateSelect().options[0]!.textContent).toBe("Add a state…");
    expect(bodyText()).not.toContain("Cancel");
  });

  it("prefills an existing listing", () => {
    mount(
      <JudgeListingForm
        initial={{ active: false, weekends: ["2026-10-17"], states: ["CA", "ZZ" as never], canTravel: true, formats: ["ld"], philosophy: "Flow judge" }}
        onSave={vi.fn()}
      />,
    );
    expect(sw("List me for hire").getAttribute("aria-checked")).toBe("false");
    expect(sw("Able to travel").getAttribute("aria-checked")).toBe("true");
    expect(bodyText()).toContain("Weekends you can judge (1 of 3)");
    expect(chips()).toEqual(["California", "ZZ"]);
    expect(formatChip("Lincoln-Douglas").getAttribute("aria-pressed")).toBe("true");
    expect((document.querySelector("#judge-philosophy") as HTMLTextAreaElement).value).toBe("Flow judge");
  });

  it("toggles whether the judge is listed for hire", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    mount(<JudgeListingForm initial={null} onSave={onSave} />);
    click(sw("List me for hire"));
    expect(sw("List me for hire").getAttribute("aria-checked")).toBe("false");
    expect(sw("List me for hire").textContent).toContain("Off");
    submit(document.querySelector("form")!);
    await vi.waitFor(() => expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ active: false })));
    click(sw("List me for hire"));
    expect(sw("List me for hire").getAttribute("aria-checked")).toBe("true");
  });

  it("adds states from the dropdown (not twice), removes them, and caps at five", () => {
    mount(<JudgeListingForm initial={null} onSave={vi.fn()} />);
    for (const id of ["CA", "NY", "TX", "FL", "WA"]) change(stateSelect(), id);
    expect(chips()).toEqual(["California", "New York", "Texas", "Florida", "Washington"]);
    expect(stateSelect().disabled).toBe(true);
    expect(stateSelect().options[0]!.textContent).toBe("Up to 5 states");
    expect([...stateSelect().options].some((o) => o.value === "CA")).toBe(false);

    click(document.querySelector('[aria-label="Remove NY"]')!);
    expect(chips()).toEqual(["California", "Texas", "Florida", "Washington"]);
    expect(stateSelect().disabled).toBe(false);
    expect([...stateSelect().options].some((o) => o.value === "NY")).toBe(true);

    change(stateSelect(), "");
    expect(document.querySelectorAll('[aria-label^="Remove"]')).toHaveLength(4);
  });

  it("saves the listing as edited", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    mount(<JudgeListingForm initial={null} onSave={onSave} />);
    click(sw("Able to travel"));
    click(boxes()[0]!);
    click(boxes()[1]!);
    change(stateSelect(), "CA");
    click(formatChip("Public Forum"));
    change(document.querySelector("#judge-philosophy")!, "Tech over truth.");
    submit(document.querySelector("form")!);
    await vi.waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave).toHaveBeenCalledWith({
      ...DEFAULT_JUDGE_LISTING,
      active: true,
      canTravel: true,
      weekends: ["2026-10-17", "2026-10-24"],
      states: ["CA"],
      formats: ["pf"],
      philosophy: "Tech over truth.",
    });
  });

  it("limits the weekends to three", () => {
    mount(<JudgeListingForm initial={null} onSave={vi.fn()} />);
    for (const box of boxes().slice(0, 3)) click(box);
    expect(bodyText()).toContain("(3 of 3)");
    expect(boxes()[3]!.disabled).toBe(true);
  });

  it("shows the rejection, or a fallback, and stays editable", async () => {
    const onSave = vi.fn().mockRejectedValueOnce(new Error("Pick the state you're in.")).mockRejectedValueOnce(undefined);
    mount(<JudgeListingForm initial={null} onSave={onSave} />);
    submit(document.querySelector("form")!);
    await vi.waitFor(() => expect(document.querySelector('[role="alert"]')?.textContent).toBe("Pick the state you're in."));
    expect(button("Save judge listing").disabled).toBe(false);
    submit(document.querySelector("form")!);
    await vi.waitFor(() =>
      expect(document.querySelector('[role="alert"]')?.textContent).toBe("Could not save your judge listing."),
    );
  });

  it("disables both buttons while saving, and offers Cancel only when given a handler", async () => {
    let finish!: () => void;
    const onCancel = vi.fn();
    const onSave = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    mount(<JudgeListingForm initial={null} onSave={onSave} onCancel={onCancel} />);
    submit(document.querySelector("form")!);
    await vi.waitFor(() => expect(button("Saving…").disabled).toBe(true));
    expect(button("Cancel").disabled).toBe(true);
    finish();
    await vi.waitFor(() => expect(button("Save judge listing").disabled).toBe(false));
    click(button("Cancel"));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("is usable inside a stateful parent", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    mount(<Harness onSave={onSave} />);
    submit(document.querySelector("form")!);
    await vi.waitFor(() => expect(document.querySelector('[data-testid="saves"]')?.textContent).toBe("1"));
  });
});
