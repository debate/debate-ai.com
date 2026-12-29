// @vitest-environment jsdom
/**
 * @fileoverview `ArgumentTreePanel` when the account refuses a saved filter
 * preset: the real hook and store, over a fake `/api/settings` client.
 */
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { useFlowStore } from "@debate-ai/round/src/state/store";
import { ArgumentTreePanel } from "../src/panels/ArgumentTreePanel";
import { sampleFlow, selectFlow } from "./helpers/flow";
import { button, change, cleanup, click, flush, installDomShims, mount } from "./helpers/panel-dom";

const saveOp = vi.hoisted(() => vi.fn());
vi.mock("@debate-ai/round/src/round/user-settings-client", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  fetchUserSettings: async () => ({ outlineFilterPresets: [], accountId: "u1" }),
  saveOutlineFilterPresetOp: saveOp,
}));
vi.mock("@debate-ai/research-evidence/src/account-sync/bulk-storage", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  setBulkItem: vi.fn(),
}));

installDomShims();
afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("ArgumentTreePanel with a refused preset", () => {
  it("takes the preset off the list and says why until dismissed", async () => {
    saveOp.mockRejectedValue(Object.assign(new Error("Remove one first."), { status: 400 }));
    useFlowStore.setState(useFlowStore.getInitialState?.() ?? {});
    selectFlow(sampleFlow(7));
    const { container } = mount(createElement(ArgumentTreePanel));
    await flush();
    click(button("Generate outline", container));
    await flush();

    change(container.querySelector('input[placeholder="Preset name"]') as HTMLInputElement, "Drops");
    click(button("Save preset", container));
    await flush();
    await flush();
    expect(saveOp).toHaveBeenCalledTimes(1);
    expect(container.querySelector("[role=alert]")?.textContent).toContain(
      '"Drops" wasn\'t saved to your account. Remove one first.',
    );
    expect(container.querySelector('[aria-label="Remove the Drops filter preset"]')).toBeNull();

    click(button("Dismiss", container));
    await flush();
    expect(container.querySelector("[role=alert]")).toBeNull();
  });
});
