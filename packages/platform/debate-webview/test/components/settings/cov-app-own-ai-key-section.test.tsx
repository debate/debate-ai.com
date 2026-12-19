/** @vitest-environment jsdom */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { OwnAiKeyForm, OwnAiKeySection } from "../../../src/components/settings/sections/OwnAiKeySection";
import { clearOwnAiKey, getOwnAiKey, setOwnAiKey } from "../../../src/lib/ai/own-ai-key";
import { bodyText, button, change, click, cleanup, flush, installDomShims, mount, submit } from "../../helpers/dom";

const input = () => document.querySelector<HTMLInputElement>("input[type=password]")!;
const OPENROUTER = "sk-or-v1-0123456789abcdef0123456789abcdef";
const ANTHROPIC = "sk-ant-api03-0123456789abcdef0123456789";

beforeAll(() => installDomShims());
beforeEach(() => {
  localStorage.clear();
  clearOwnAiKey();
});
afterEach(() => {
  cleanup();
  clearOwnAiKey();
});

describe("OwnAiKeyForm", () => {
  it("links to OpenRouter's key page and keeps Save disabled until something is typed", () => {
    mount(<OwnAiKeyForm />);
    const link = document.querySelector<HTMLAnchorElement>("a")!;
    expect(link.href).toBe("https://openrouter.ai/settings/keys");
    expect(link.target).toBe("_blank");
    expect(button("Save key").disabled).toBe(true);
    change(input(), "   ");
    expect(button("Save key").disabled).toBe(true);
    change(input(), "x");
    expect(button("Save key").disabled).toBe(false);
  });

  it("saves an OpenRouter key, clears the field, notifies the caller and shows the masked key", async () => {
    const onSaved = vi.fn();
    mount(<OwnAiKeyForm onSaved={onSaved} />);
    change(input(), OPENROUTER);
    submit(document.querySelector("form")!);
    await flush();
    expect(getOwnAiKey()).toEqual({ provider: "openrouter", key: OPENROUTER });
    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(bodyText()).toContain("Using your OpenRouter key");
    expect(bodyText()).not.toContain(OPENROUTER);
    expect(document.querySelector("code")!.textContent).toContain(OPENROUTER.slice(-4));
  });

  it("names the provider for an Anthropic key", async () => {
    mount(<OwnAiKeyForm />);
    change(input(), ANTHROPIC);
    click(button("Save key"));
    await flush();
    expect(bodyText()).toContain("Using your Anthropic key");
  });

  it("rejects something that is not a recognised key, keeping the draft and flagging the field", async () => {
    const onSaved = vi.fn();
    mount(<OwnAiKeyForm onSaved={onSaved} />);
    change(input(), "not-a-key");
    submit(document.querySelector("form")!);
    await flush();
    expect(bodyText()).toContain("doesn't look like an OpenRouter");
    expect(input().getAttribute("aria-invalid")).toBe("true");
    expect(input().value).toBe("not-a-key");
    expect(getOwnAiKey()).toBeNull();
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("drops the error as soon as the person edits the field", async () => {
    mount(<OwnAiKeyForm />);
    change(input(), "bad");
    submit(document.querySelector("form")!);
    await flush();
    change(input(), "bad2");
    expect(bodyText()).not.toContain("doesn't look like");
    expect(input().hasAttribute("aria-invalid")).toBe(false);
  });

  it("shows a key that was already saved and removes it on request", async () => {
    setOwnAiKey(OPENROUTER);
    mount(<OwnAiKeyForm />);
    await flush();
    expect(bodyText()).toContain("Using your OpenRouter key");
    expect(document.querySelector("input")).toBeNull();
    click(button("Remove"));
    expect(getOwnAiKey()).toBeNull();
    expect(input()).toBeTruthy();
  });

  it("follows changes made elsewhere (another form, another tab's store)", async () => {
    mount(<OwnAiKeyForm />);
    expect(input()).toBeTruthy();
    setOwnAiKey(ANTHROPIC);
    await flush();
    expect(bodyText()).toContain("Using your Anthropic key");
  });

  it("stops listening on unmount", async () => {
    const view = mount(<OwnAiKeyForm />);
    view.unmount();
    expect(() => setOwnAiKey(OPENROUTER)).not.toThrow();
  });
});

describe("OwnAiKeySection", () => {
  it("wraps the form in a labelled section", () => {
    mount(<OwnAiKeySection />);
    const section = document.querySelector("section#own-ai-key")!;
    expect(section.getAttribute("aria-labelledby")).toBe("own-ai-key-heading");
    expect(section.textContent).toContain("Your own AI key");
    expect(section.querySelector("input")).toBeTruthy();
  });
});
