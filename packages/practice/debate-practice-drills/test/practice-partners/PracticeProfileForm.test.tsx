/** @vitest-environment jsdom */
/**
 * @fileoverview The practice profile form: role switches, chip toggles, the
 * coaching-details field that appears with the coaching roles, and saving.
 */
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { ChipGroup, Field, PracticeProfileForm, RoleToggle } from "../../src/practice-partners/ui/PracticeProfileForm";
import { DEFAULT_PRACTICE_PROFILE } from "../../src/practice-partners/types";
import { bodyText, button, change, cleanup, click, mount, submit } from "../helpers/panel-dom";

const sw = (title: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('[role="switch"]')].find((el) => el.textContent?.includes(title))!;
const chip = (group: string, label: string) =>
  [...document.querySelectorAll(`[role="group"][aria-label="${group}"] button`)].find(
    (el) => el.textContent?.trim() === label,
  ) as HTMLButtonElement;

describe("PracticeProfileForm", () => {
  afterEach(cleanup);

  it("starts from the defaults when there is no saved profile", () => {
    mount(<PracticeProfileForm initial={null} onSave={vi.fn()} />);
    for (const title of ["Open to challenges", "Volunteer to judge", "Volunteer to coach", "Team that needs a coach"]) {
      expect(sw(title).getAttribute("aria-checked")).toBe("false");
      expect(sw(title).textContent).toContain("Off");
    }
    expect((document.querySelector("#practice-speed") as HTMLSelectElement).value).toBe("moderate");
    expect((document.querySelector("#practice-level") as HTMLSelectElement).value).toBe("novice");
    expect(document.querySelector("#practice-coaching-details")).toBeNull();
    expect(bodyText()).not.toContain("Cancel");
  });

  it("prefills from the saved profile", () => {
    mount(
      <PracticeProfileForm
        initial={{ ...DEFAULT_PRACTICE_PROFILE, asJudge: true, formats: ["ld"], level: "college", availability: "weekends", note: "n" }}
        onSave={vi.fn()}
      />,
    );
    expect(sw("Volunteer to judge").getAttribute("aria-checked")).toBe("true");
    expect(sw("Volunteer to judge").textContent).toContain("On");
    expect(chip("Formats", "Lincoln-Douglas").getAttribute("aria-pressed")).toBe("true");
    expect(chip("Formats", "Policy").getAttribute("aria-pressed")).toBe("false");
    expect((document.querySelector("#practice-level") as HTMLSelectElement).value).toBe("college");
    expect((document.querySelector("#practice-availability") as HTMLInputElement).value).toBe("weekends");
    expect((document.querySelector("#practice-note") as HTMLTextAreaElement).value).toBe("n");
  });

  it("shows the coaching details field for either coaching role, with the matching placeholder", () => {
    mount(<PracticeProfileForm initial={null} onSave={vi.fn()} />);
    click(sw("Volunteer to coach"));
    const details = () => document.querySelector("#practice-coaching-details") as HTMLTextAreaElement;
    expect(details().placeholder).toContain("What you can coach");
    click(sw("Volunteer to coach"));
    expect(details()).toBeNull();
    click(sw("Team that needs a coach"));
    expect(details().placeholder).toContain("Who your team is");
    change(details(), "Zoom, Tuesdays");
    expect(details().value).toBe("Zoom, Tuesdays");
  });

  it("toggles chips on and off", () => {
    mount(<PracticeProfileForm initial={null} onSave={vi.fn()} />);
    click(chip("Formats", "Public Forum"));
    click(chip("Formats", "Policy"));
    expect(chip("Formats", "Public Forum").getAttribute("aria-pressed")).toBe("true");
    click(chip("Formats", "Public Forum"));
    expect(chip("Formats", "Public Forum").getAttribute("aria-pressed")).toBe("false");
    expect(chip("Formats", "Policy").getAttribute("aria-pressed")).toBe("true");
  });

  it("saves everything that was edited", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    mount(<PracticeProfileForm initial={null} onSave={onSave} />);
    click(sw("Open to challenges"));
    click(sw("Volunteer to judge"));
    click(sw("Volunteer to coach"));
    change(document.querySelector("#practice-coaching-details")!, "details");
    click(chip("Formats", "Public Forum"));
    click(chip("Styles", "Critiques"));
    change(document.querySelector("#practice-speed")!, "fast");
    change(document.querySelector("#practice-level")!, "jv");
    change(document.querySelector("#practice-availability")!, "evenings");
    change(document.querySelector("#practice-note")!, "work on rebuttals");
    submit(document.querySelector("form")!);
    await vi.waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave).toHaveBeenCalledWith({
      asCompetitor: true,
      asJudge: true,
      asCoach: true,
      seeksCoach: false,
      coachingDetails: "details",
      formats: ["pf"],
      styles: ["critiques"],
      speed: "fast",
      level: "jv",
      availability: "evenings",
      note: "work on rebuttals",
    });
    await vi.waitFor(() => expect(button("Save practice profile").disabled).toBe(false));
  });

  it("disables saving while it is in flight", async () => {
    let finish!: () => void;
    const onSave = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    mount(<PracticeProfileForm initial={null} onSave={onSave} onCancel={vi.fn()} />);
    submit(document.querySelector("form")!);
    await vi.waitFor(() => expect(button("Saving…").disabled).toBe(true));
    expect(button("Cancel").disabled).toBe(true);
    finish();
    await vi.waitFor(() => expect(button("Save practice profile").disabled).toBe(false));
  });

  it("shows the save error, or a fallback when the rejection has no message", async () => {
    const onSave = vi.fn().mockRejectedValueOnce(new Error("Pick your experience level.")).mockRejectedValueOnce(null);
    mount(<PracticeProfileForm initial={null} onSave={onSave} />);
    submit(document.querySelector("form")!);
    await vi.waitFor(() =>
      expect(document.querySelector('[role="alert"]')?.textContent).toBe("Pick your experience level."),
    );
    submit(document.querySelector("form")!);
    await vi.waitFor(() =>
      expect(document.querySelector('[role="alert"]')?.textContent).toBe("Could not save your practice profile."),
    );
  });

  it("offers Cancel only when given a handler", () => {
    const onCancel = vi.fn();
    mount(<PracticeProfileForm initial={null} onSave={vi.fn()} onCancel={onCancel} />);
    click(button("Cancel"));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});

describe("profile form building blocks", () => {
  afterEach(cleanup);

  it("ChipGroup marks highlighted, unselected options and reports the next selection", () => {
    const onChange = vi.fn();
    mount(
      <ChipGroup
        label="Pick"
        options={[
          { id: "a", label: "A" },
          { id: "b", label: "B" },
        ]}
        selected={["a"]}
        highlight={["a", "b"]}
        onChange={onChange}
      />,
    );
    const a = chip("Pick", "A");
    const b = chip("Pick", "B");
    expect(b.className).toContain("border-primary/60");
    expect(a.className).not.toContain("border-primary/60");
    click(b);
    expect(onChange).toHaveBeenLastCalledWith(["a", "b"]);
    click(a);
    expect(onChange).toHaveBeenLastCalledWith([]);
  });

  it("Field renders its label, optional hint and children; RoleToggle reports its toggle", () => {
    const onToggle = vi.fn();
    mount(
      <div>
        <Field label="Label" htmlFor="x" hint="A hint">
          <input id="x" />
        </Field>
        <Field label="Bare">
          <span>child</span>
        </Field>
        <RoleToggle on={false} onToggle={onToggle} icon={<i />} title="Role" description="Does things" />
      </div>,
    );
    expect(bodyText()).toContain("A hint");
    expect(document.querySelector('label[for="x"]')?.textContent).toBe("Label");
    expect(document.querySelectorAll("p")).toHaveLength(1);
    click(sw("Role"));
    expect(onToggle).toHaveBeenCalledTimes(1);
  });
});
