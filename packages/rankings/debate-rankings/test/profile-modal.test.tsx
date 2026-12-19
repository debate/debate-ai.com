// @vitest-environment jsdom
/**
 * @fileoverview The modal behind a team profile's "Simulate matchup" and
 * "Prediction markets" buttons: children mount only while open, and the X
 * button, a backdrop click and the dialog's own close (Escape) all close it.
 */
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { ProfileModal } from "../src/leaderboard/profile/ProfileModal";
import { click, flush, mount, type Mounted } from "./helpers/mount";

let view: Mounted | null = null;
afterEach(async () => {
  await view?.unmount();
  view = null;
});

const modal = (open: boolean, onClose = () => {}) => (
  <ProfileModal open={open} onClose={onClose} label="Simulate">
    <section data-testid="content">Heavy content</section>
  </ProfileModal>
);

describe("ProfileModal", () => {
  it("mounts nothing while closed and shows a labelled, scrollable dialog once open", async () => {
    view = await mount(modal(false));
    const dialog = view.container.querySelector("dialog") as HTMLDialogElement;
    expect(dialog.hasAttribute("open")).toBe(false);
    expect(view.container.querySelector('[data-testid="content"]')).toBeNull();

    await view.rerender(modal(true));
    expect(dialog.hasAttribute("open")).toBe(true);
    expect(dialog.getAttribute("aria-label")).toBe("Simulate");
    expect(view.container.querySelector('[data-testid="content"]')?.textContent).toBe("Heavy content");
    expect(view.container.querySelector("[data-profile-modal-body]")?.className).toContain("overflow-y-auto");

    await view.rerender(modal(false));
    expect(dialog.hasAttribute("open")).toBe(false);
    expect(view.container.querySelector('[data-testid="content"]')).toBeNull();
  });

  it("closes from the X button and the backdrop, but not from a click inside", async () => {
    const onClose = vi.fn();
    view = await mount(modal(true, onClose));
    await click(view.container.querySelector('button[aria-label="Close"]') as HTMLElement);
    expect(onClose).toHaveBeenCalledTimes(1);
    await click(view.container.querySelector('[data-testid="content"]') as HTMLElement);
    expect(onClose).toHaveBeenCalledTimes(1);
    await click(view.container.querySelector("dialog") as HTMLElement);
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("closes when the dialog closes itself, as Escape does", async () => {
    const onClose = vi.fn();
    view = await mount(modal(true, onClose));
    await flush(() => {
      view!.container.querySelector("dialog")!.dispatchEvent(new Event("close"));
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
