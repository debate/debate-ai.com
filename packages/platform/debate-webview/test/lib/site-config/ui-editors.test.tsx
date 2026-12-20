// @vitest-environment jsdom
/**
 * Render + save-path coverage for SiteConfigEditor and FirstRunConfigGate.
 */
import { createElement } from "react";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { FirstRunConfigGate } from "../../../src/components/admin/config/FirstRunConfigGate";
import { SiteConfigEditor } from "../../../src/components/admin/config/SiteConfigEditor";
import { cn } from "../../../src/ui/lib/utils";
import { Button } from "../../../src/ui/primitives/button";
import type { SiteConfigPart } from "../../../src/lib/site-config/types";
import { cleanup, click, flush, installDomShims, mount } from "./ui-helpers";

beforeEach(installDomShims);
afterEach(cleanup);

async function typeInto(input: HTMLInputElement, value: string): Promise<void> {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  await act(async () => {
    setter?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await flush();
}

const sitePart = (overrides: Partial<SiteConfigPart["groups"][0]["items"][0]> = {}): SiteConfigPart => ({
  key: "site",
  description: "Identity fields for this deploy.",
  groups: [
    {
      title: "Identity",
      items: [
        {
          id: "site.app_name",
          label: "Site name",
          value: "Debate AI",
          editValue: "Debate AI",
          source: "site.ts",
          origin: "code",
          input: "text",
          required: true,
          ...overrides,
        },
        {
          id: "site.support_email",
          label: "Support email",
          value: "support@debate-ai.com",
          editValue: "support@debate-ai.com",
          source: "site.ts",
          origin: "code",
          input: "email",
        },
      ],
    },
  ],
});

describe("cn", () => {
  it("merges conflicting tailwind classes", () => {
    expect(cn("px-2", false && "hidden", "px-4")).toBe("px-4");
  });
});

describe("Button primitive", () => {
  it("renders a button with the given label", () => {
    const { container } = mount(createElement(Button, null, "Save"));
    expect(container.querySelector("button")?.textContent).toBe("Save");
  });
});

describe("SiteConfigEditor", () => {
  it("disables save until a field changes, then saves successfully", async () => {
    const onSave = vi.fn(async () => ({ applied: 1, files: ["site.ts"] }));
    const { container } = mount(
      createElement(SiteConfigEditor, { part: sitePart(), onSave, canRebuild: true }),
    );
    expect(container.textContent).toContain("Site name and domain");
    expect(container.textContent).toContain("In git");

    const save = Array.from(container.querySelectorAll("button")).find((b) => b.textContent === "Save")!;
    expect(save.disabled).toBe(true);

    const input = container.querySelector("#site-config-site\\.app_name") as HTMLInputElement;
    expect(input).toBeTruthy();
    await typeInto(input, "Acme Debate");

    const saveAfter = Array.from(container.querySelectorAll("button")).find((b) => b.textContent === "Save")!;
    expect(saveAfter.disabled).toBe(false);
    click(saveAfter);
    await flush();
    expect(onSave).toHaveBeenCalledWith([{ id: "site.app_name", value: "Acme Debate" }], false);
    expect(container.textContent).toMatch(/Updated 1 value|Saved/);
  });

  it("surfaces save errors from the host", async () => {
    const onSave = vi.fn(async () => ({ applied: 0, error: "commit failed" }));
    const part = sitePart({ editValue: "Old", value: "Old" });
    const { container } = mount(createElement(SiteConfigEditor, { part, onSave }));
    const input = container.querySelector("#site-config-site\\.app_name") as HTMLInputElement;
    await typeInto(input, "New name");
    const save = Array.from(container.querySelectorAll("button")).find((b) => b.textContent === "Save")!;
    click(save);
    await flush();
    expect(container.textContent).toContain("commit failed");
  });

  it("renders a secret field placeholder when the secret is already set", () => {
    const part: SiteConfigPart = {
      key: "api-limits",
      description: "Limits",
      groups: [
        {
          title: "Secrets",
          items: [
            {
              id: "env.token",
              label: "Token",
              value: "set",
              editValue: "",
              source: "TOKEN",
              origin: "env",
              input: "secret",
              secret: true,
              secretSet: true,
            },
          ],
        },
      ],
    };
    const { container } = mount(
      createElement(SiteConfigEditor, { part, onSave: async () => ({ applied: 0 }) }),
    );
    expect(container.textContent).toContain("Environment");
    expect(container.textContent).toContain("currently set");
    expect((container.querySelector("input") as HTMLInputElement).placeholder).toMatch(/Leave blank/);
  });
});

describe("FirstRunConfigGate", () => {
  it("opens when required fields are empty and saves trimmed values", async () => {
    const onSave = vi.fn(async () => ({ applied: 1 }));
    const onComplete = vi.fn();
    const parts = [sitePart({ value: "", editValue: "" })];
    mount(
      createElement(FirstRunConfigGate, {
        parts,
        onSave,
        onComplete,
        canRebuild: false,
      }),
    );
    await flush();
    // Radix Dialog portals into document.body.
    expect(document.body.textContent).toContain("Set up this site");
    expect(document.body.textContent).toContain("Site name");

    const input = document.querySelector("#first-run-site\\.app_name") as HTMLInputElement;
    expect(input).toBeTruthy();
    await typeInto(input, "  New Site  ");

    const save = Array.from(document.querySelectorAll("button")).find((b) => b.textContent === "Save")!;
    expect(save.disabled).toBe(false);
    click(save);
    await flush();
    expect(onSave).toHaveBeenCalledWith([{ id: "site.app_name", value: "New Site" }], false);
    expect(onComplete).toHaveBeenCalled();
  });

  it("shows an error when save fails", async () => {
    const onSave = vi.fn(async () => {
      throw new Error("boom");
    });
    const parts = [sitePart({ value: "", editValue: "" })];
    mount(createElement(FirstRunConfigGate, { parts, onSave }));
    await flush();
    const input = document.querySelector("#first-run-site\\.app_name") as HTMLInputElement;
    await typeInto(input, "Ready");
    click(Array.from(document.querySelectorAll("button")).find((b) => b.textContent === "Save")!);
    await flush();
    expect(document.body.textContent).toContain("boom");
  });
});
