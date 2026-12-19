// @vitest-environment jsdom
/**
 * @fileoverview When the topic list has nothing for the default format, the
 * New Challenge form opens on "Write my own…" instead of a listed resolution.
 */

import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { NewChallengeForm } from "../../src/debate-challenges/ui/NewChallengeForm";
import { button } from "../helpers/dom";
import { click, flush, mount, type, type Mounted } from "../helpers/mount";

vi.mock("../../src/debate-challenges/topics", () => ({
  challengeTopicsFor: () => [],
  challengeTopicLabel: () => "unused",
}));

let mounted: Mounted | null = null;
afterEach(async () => {
  await mounted?.unmount();
  mounted = null;
});

describe("NewChallengeForm with no listed topics", () => {
  it("opens on a blank resolution box and sends what the debater writes", async () => {
    const onSubmit = vi.fn(async () => {});
    mounted = await mount(createElement(NewChallengeForm, { onSubmit }));
    const select = mounted.container.querySelectorAll("select")[1] as HTMLSelectElement;
    expect(select.value).toBe("__custom__");
    const input = mounted.container.querySelector('[aria-label="Your resolution"]') as HTMLInputElement;
    expect(input.value).toBe("");
    const send = button(mounted.container, "Send challenge");
    expect(send.disabled).toBe(true);
    await click(button(mounted.container, "Negative"));
    await type(input, "Resolved: tests should be written first.");
    expect(send.disabled).toBe(false);
    await click(send);
    await flush(async () => {});
    expect(onSubmit).toHaveBeenCalledWith({
      opponentId: "ai",
      aiLevel: "varsity",
      format: "pf",
      topic: "Resolved: tests should be written first.",
      side: "neg",
    });
  });
});
