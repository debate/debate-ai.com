// @vitest-environment jsdom
/**
 * @fileoverview `CommentComposer` mounted for real: when it is allowed to send,
 * which keys send, and what Cancel throws away.
 */

import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { CommentComposer } from "../src/CommentComposer";
import { MAX_COMMENT_BODY_LENGTH } from "../src/types";
import { button, click, cleanup, find, findAll, flush, focus, mount, type } from "./helpers/mount";

async function keyDown(
  target: HTMLElement,
  key: string,
  modifiers: { ctrlKey?: boolean; metaKey?: boolean; shiftKey?: boolean } = {},
): Promise<KeyboardEvent> {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...modifiers });
  await flush(() => {
    target.dispatchEvent(event);
  });
  return event;
}

function composer(props: Partial<Parameters<typeof CommentComposer>[0]> = {}) {
  return (
    <CommentComposer
      placeholder="Add a comment"
      submitLabel="Comment"
      onSubmit={vi.fn().mockResolvedValue(undefined)}
      {...props}
    />
  );
}

describe("CommentComposer", () => {
  afterEach(cleanup);

  it("stays a single quiet line, with no buttons, until it is touched", async () => {
    const { container } = await mount(composer());
    expect(container.querySelector("button")).toBeNull();
    expect(find<HTMLTextAreaElement>(container, "textarea").rows).toBe(1);

    await focus(find(container, "textarea"));
    expect(findAll(container, "button").map((b) => b.textContent)).toEqual(["Cancel", "Comment"]);
  });

  it("shows its buttons from the start in the compact (reply) form", async () => {
    const { container } = await mount(composer({ compact: true, submitLabel: "Reply" }));
    expect(findAll(container, "button").map((b) => b.textContent)).toEqual(["Cancel", "Reply"]);
    expect(find<HTMLTextAreaElement>(container, "textarea").rows).toBe(1);
  });

  it("will not send blank text, and trims what it does send", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const { container } = await mount(composer({ compact: true, onSubmit }));
    const textarea = find<HTMLTextAreaElement>(container, "textarea");

    expect(button(container, "Comment").disabled).toBe(true);
    await type(textarea, "   ");
    expect(button(container, "Comment").disabled).toBe(true);
    await click(button(container, "Comment"));
    expect(onSubmit).not.toHaveBeenCalled();

    await type(textarea, "  hello there \n");
    await click(button(container, "Comment"));
    expect(onSubmit).toHaveBeenCalledWith("hello there");
    expect(textarea.value).toBe("");
  });

  it("sends on a plain Enter but not on Shift+Enter in the full composer", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const { container } = await mount(composer({ onSubmit }));
    const textarea = find<HTMLTextAreaElement>(container, "textarea");
    await type(textarea, "first line");

    const shifted = await keyDown(textarea, "Enter", { shiftKey: true });
    expect(shifted.defaultPrevented).toBe(false);
    expect(onSubmit).not.toHaveBeenCalled();

    const plain = await keyDown(textarea, "Enter");
    expect(plain.defaultPrevented).toBe(true);
    expect(onSubmit).toHaveBeenCalledWith("first line");
  });

  it("leaves a plain Enter as a newline in the compact composer, and sends on Ctrl or Cmd+Enter", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const { container } = await mount(composer({ compact: true, onSubmit }));
    const textarea = find<HTMLTextAreaElement>(container, "textarea");
    await type(textarea, "a reply");

    const plain = await keyDown(textarea, "Enter");
    expect(plain.defaultPrevented).toBe(false);
    expect(onSubmit).not.toHaveBeenCalled();

    await keyDown(textarea, "Enter", { ctrlKey: true });
    expect(onSubmit).toHaveBeenCalledTimes(1);

    await type(textarea, "another");
    await keyDown(textarea, "Enter", { metaKey: true });
    expect(onSubmit).toHaveBeenCalledTimes(2);
    expect(onSubmit).toHaveBeenLastCalledWith("another");
  });

  it("ignores other keys", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const { container } = await mount(composer({ onSubmit }));
    const textarea = find<HTMLTextAreaElement>(container, "textarea");
    await type(textarea, "text");

    const event = await keyDown(textarea, "a", { ctrlKey: true });
    expect(event.defaultPrevented).toBe(false);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("clears the text and calls onCancel when Cancel is clicked", async () => {
    const onCancel = vi.fn();
    const { container } = await mount(composer({ compact: true, onCancel }));
    const textarea = find<HTMLTextAreaElement>(container, "textarea");
    await type(textarea, "draft");

    await click(button(container, "Cancel"));

    expect(textarea.value).toBe("");
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("will not send while submitting or disabled, and labels the busy state", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const busy = await mount(composer({ compact: true, submitting: true, onSubmit }));
    await type(find<HTMLTextAreaElement>(busy.container, "textarea"), "text");
    expect(button(busy.container, "Posting…").disabled).toBe(true);
    expect(button(busy.container, "Cancel").disabled).toBe(true);
    await keyDown(find(busy.container, "textarea"), "Enter", { ctrlKey: true });

    const off = await mount(composer({ compact: true, disabled: true, onSubmit }));
    expect(find<HTMLTextAreaElement>(off.container, "textarea").disabled).toBe(true);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("counts down the characters left only when the limit is near", async () => {
    const { container } = await mount(composer({ compact: true }));
    const textarea = find<HTMLTextAreaElement>(container, "textarea");
    expect(container.querySelector(".tabular-nums")).toBeNull();

    await type(textarea, "x".repeat(MAX_COMMENT_BODY_LENGTH - 499));
    expect(find(container, ".tabular-nums").textContent).toBe("499");
  });

  it("uses its placeholder as the accessible name", async () => {
    const { container } = await mount(composer({ placeholder: "Reply to Ana" }));
    expect(find(container, "textarea").getAttribute("aria-label")).toBe("Reply to Ana");
  });

  it("keeps the text and says why when a comment isn't posted, then clears both once it is", async () => {
    const onSubmit = vi.fn().mockRejectedValueOnce(new Error("The server is busy.")).mockResolvedValue(undefined);
    const { container } = await mount(composer({ onSubmit }));
    const textarea = find<HTMLTextAreaElement>(container, "textarea");
    await type(textarea, "a long thought");
    await click(button(container, "Comment"));

    expect(textarea.value).toBe("a long thought");
    const alert = find(container, '[role="alert"]');
    expect(alert.textContent).toBe("The server is busy.");
    expect(textarea.getAttribute("aria-describedby")).toBe(alert.id);

    await click(button(container, "Comment"));
    expect(onSubmit).toHaveBeenCalledTimes(2);
    expect(textarea.value).toBe("");
    expect(container.querySelector('[role="alert"]')).toBeNull();
  });

  it("drops the failure message on Cancel", async () => {
    const onSubmit = vi.fn().mockRejectedValue(new Error("The server is busy."));
    const { container } = await mount(composer({ compact: true, onSubmit }));
    await type(find<HTMLTextAreaElement>(container, "textarea"), "text");
    await click(button(container, "Comment"));
    expect(container.querySelector('[role="alert"]')).not.toBeNull();

    await click(button(container, "Cancel"));
    expect(container.querySelector('[role="alert"]')).toBeNull();
  });

  it("posts once however often it is clicked while sending", async () => {
    let finish = () => {};
    const onSubmit = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    const { container } = await mount(composer({ onSubmit }));
    const textarea = find<HTMLTextAreaElement>(container, "textarea");
    await type(textarea, "once");

    // Both in one tick, before the button has re-rendered as disabled.
    const send = button(container, "Comment");
    await flush(() => {
      send.click();
      send.click();
    });
    expect(button(container, "Posting…").disabled).toBe(true);
    expect(textarea.readOnly).toBe(true);
    await keyDown(textarea, "Enter");
    expect(onSubmit).toHaveBeenCalledTimes(1);

    await flush(() => finish());
    expect(textarea.readOnly).toBe(false);
    expect(textarea.value).toBe("");
  });
});
