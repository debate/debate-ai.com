/** @vitest-environment jsdom */
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { VariablesSection } from "../../../src/components/admin/env/VariablesSection";
import { bodyText, button, change, cleanup, clickAsync, flush, installDomShims, jsonResponse, mockFetch, mount, submit, toggle } from "../../helpers/dom";
import type { FetchCall } from "../../helpers/dom";

const VARS = {
  script: "d-ebate-app",
  vars: [
    { name: "ADMIN_EMAIL", kind: "plain_text", value: "boss@example.com", protected: true, inWrangler: true },
    { name: "RESEND_API_KEY", kind: "secret_text", protected: false, inWrangler: false },
    { name: "SITE_NAME", kind: "plain_text", value: "Debate", protected: false, inWrangler: false },
  ],
  bindings: [{ name: "debate_db", type: "d1", protected: true }],
  protectedVars: { ADMIN_EMAIL: "The hardcoded admin." },
  wrangler: null,
  wranglerError: null,
  warnings: [],
};

const entry = (over: Record<string, unknown>) => ({
  name: "SITE_NAME",
  action: "update",
  kind: "plain_text",
  previousKind: "plain_text",
  before: "Debate",
  after: "New",
  protected: false,
  warnings: [],
  ...over,
});

const plan = (over: Record<string, unknown> = {}) => ({
  entries: [entry({})],
  hasDeletes: false,
  hasProtected: false,
  needsRebuild: [],
  warnings: [],
  ...over,
});

const row = (name: string) => document.querySelector(`[data-testid='row-${name}']`) as HTMLElement;
const labelled = (label: string) => document.querySelector(`[aria-label='${label}']`) as HTMLInputElement & HTMLButtonElement;
const byId = (id: string) => document.getElementById(id) as HTMLInputElement & HTMLSelectElement;
const staged = () => document.querySelector("[data-testid=staged]") as HTMLElement | null;
const diff = (name: string) => document.querySelector(`[data-testid='diff-${name}']`) as HTMLElement;

type Props = Partial<React.ComponentProps<typeof VariablesSection>>;

async function render(vars: unknown = VARS, extra: Parameters<typeof mockFetch>[0] = [], props: Props = {}) {
  const api = mockFetch([...extra, { match: "/api/admin/env/vars", respond: vars }]);
  const onApplied = vi.fn();
  const onRebuild = vi.fn();
  mount(<VariablesSection enabled canRebuild onRebuild={onRebuild} onApplied={onApplied} {...props} />);
  await flush();
  return { ...api, onApplied, onRebuild };
}

beforeAll(installDomShims);
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("VariablesSection loading", () => {
  it("is inert until enabled, then loads, and forgets its data when disabled again", async () => {
    const { calls } = mockFetch([{ match: "/api/admin/env/vars", respond: VARS }]);
    const view = mount(<VariablesSection enabled={false} canRebuild onRebuild={vi.fn()} onApplied={vi.fn()} />);
    await flush();
    expect(bodyText()).toContain("Save the Cloudflare token and account ID above");
    expect(calls).toHaveLength(0);
    view.rerender(<VariablesSection enabled canRebuild onRebuild={vi.fn()} onApplied={vi.fn()} />);
    await flush();
    expect(bodyText()).toContain("Variables and secrets · d-ebate-app");
    view.rerender(<VariablesSection enabled={false} canRebuild onRebuild={vi.fn()} onApplied={vi.fn()} />);
    await flush();
    expect(bodyText()).toContain("Save the Cloudflare token");
  });

  it("shows a load error", async () => {
    mockFetch([{ match: "/api/admin/env/vars", respond: { error: "Cloudflare said 403" }, status: 403 }]);
    mount(<VariablesSection enabled canRebuild onRebuild={vi.fn()} onApplied={vi.fn()} />);
    await flush();
    expect(document.querySelector("[role=alert]")!.textContent).toBe("Cloudflare said 403");
    expect(bodyText()).not.toContain("Loading…");
  });

  it("shows server warnings, a wrangler read error and the binding list", async () => {
    await render({ ...VARS, warnings: ["Token expires soon"], wranglerError: "ENOENT", bindings: [{ name: "debate_db", type: "d1", protected: true }, { name: "CACHE", type: "kv", protected: false }] });
    expect(bodyText()).toContain("Token expires soon");
    expect(bodyText()).toContain("Could not read wrangler.jsonc, so config-owned variables are not flagged: ENOENT");
    expect(bodyText()).toContain("debate_db (d1), CACHE (kv)");
  });

  it("says when the Worker has no variables", async () => {
    await render({ ...VARS, vars: [], bindings: [] });
    expect(bodyText()).toContain("This Worker has no variables or secrets yet.");
    expect(bodyText()).not.toContain("managed in wrangler.jsonc and left alone");
  });
});

describe("VariablesSection staging", () => {
  it("stages an edit, shows the pending value, and Undo removes it", async () => {
    await render();
    await clickAsync(labelled("Edit SITE_NAME"));
    expect(labelled("New value for SITE_NAME").value).toBe("Debate");
    change(labelled("New value for SITE_NAME"), "New name");
    await clickAsync(button("Stage", row("SITE_NAME")));
    expect(row("SITE_NAME").textContent).toContain("→ New name");
    expect(staged()!.textContent).toContain("1 staged change");
    expect(staged()!.textContent).toContain("update SITE_NAME (Text)");
    await clickAsync(labelled("Undo SITE_NAME"));
    expect(row("SITE_NAME").textContent).not.toContain("→");
    expect(staged()).toBeNull();
  });

  it("Cancel abandons an edit; a secret edit starts blank and a blank secret is not staged", async () => {
    await render();
    await clickAsync(labelled("Edit SITE_NAME"));
    await clickAsync(button("Cancel", row("SITE_NAME")));
    expect(labelled("Edit SITE_NAME")).not.toBeNull();
    expect(staged()).toBeNull();

    await clickAsync(labelled("Edit RESEND_API_KEY"));
    expect(labelled("New value for RESEND_API_KEY").value).toBe("");
    expect(labelled("New value for RESEND_API_KEY").type).toBe("password");
    await clickAsync(button("Stage", row("RESEND_API_KEY")));
    expect(staged()).toBeNull();

    await clickAsync(labelled("Edit RESEND_API_KEY"));
    change(labelled("New value for RESEND_API_KEY"), "re_new");
    await clickAsync(button("Stage", row("RESEND_API_KEY")));
    expect(row("RESEND_API_KEY").textContent).toContain("new secret value (hidden)");
    expect(row("RESEND_API_KEY").textContent).not.toContain("re_new");
  });

  it("stages a deletion with a strike-through, and Unstage clears it", async () => {
    await render();
    await clickAsync(labelled("Delete SITE_NAME"));
    expect(row("SITE_NAME").querySelector("span.line-through")).not.toBeNull();
    expect(staged()!.textContent).toContain("delete SITE_NAME");
    await clickAsync(labelled("Unstage SITE_NAME"));
    expect(staged()).toBeNull();
    expect(row("SITE_NAME").querySelector("span.line-through")).toBeNull();
  });

  it("flags protected names in the staged list", async () => {
    await render();
    await clickAsync(labelled("Delete ADMIN_EMAIL"));
    expect(staged()!.textContent).toContain("protected");
  });

  it("validates a new variable's name and requires a value for a secret", async () => {
    await render();
    change(byId("env-new-name"), "1BAD");
    submit(document.querySelector("form")!);
    expect(bodyText()).toContain('"1BAD" is not a valid name');
    expect(staged()).toBeNull();

    change(byId("env-new-name"), "NEW_SECRET");
    change(byId("env-new-kind"), "secret_text");
    expect(byId("env-new-value").type).toBe("password");
    submit(document.querySelector("form")!);
    expect(bodyText()).toContain("A secret needs a value.");
    expect(staged()).toBeNull();
    expect(byId("env-new-name").value).toBe("NEW_SECRET");

    change(byId("env-new-value"), "s3");
    submit(document.querySelector("form")!);
    expect(staged()!.textContent).toContain("add NEW_SECRET (Secret)");
    expect(byId("env-new-name").value).toBe("");
    expect(byId("env-new-kind").value).toBe("plain_text");
  });

  it("allows an empty plain-text value and a JSON variable", async () => {
    await render();
    change(byId("env-new-name"), "EMPTY_OK");
    submit(document.querySelector("form")!);
    change(byId("env-new-name"), "CONFIG");
    change(byId("env-new-kind"), "json");
    change(byId("env-new-value"), '{"a":1}');
    submit(document.querySelector("form")!);
    expect(staged()!.textContent).toContain("2 staged changes");
    expect(staged()!.textContent).toContain("add EMPTY_OK (Text)");
    expect(staged()!.textContent).toContain("add CONFIG (JSON)");
    expect(button("Stage variable").disabled).toBe(true);
  });

  it("bulk stages .env text, reports skipped lines, keeps existing secrets secret", async () => {
    await render();
    change(labelled("Bulk .env entries"), "RESEND_API_KEY=re_x\nSITE_NAME=Hi\nNEW_ONE=1\nnot valid line");
    await clickAsync(button("Stage pasted entries"));
    const text = staged()!.textContent!;
    expect(text).toContain("3 staged changes");
    expect(text).toContain("update RESEND_API_KEY (Secret)");
    expect(text).toContain("update SITE_NAME (Text)");
    expect(text).toContain("add NEW_ONE (Text)");
    expect(bodyText()).toContain("Staged 3 entries. Skipped:");
    expect(labelled("Bulk .env entries").value).toBe("");

    change(labelled("Bulk .env entries"), "ONLY=1");
    toggle(document.querySelector("details input[type=checkbox]") as HTMLInputElement);
    await clickAsync(button("Stage pasted entries"));
    expect(bodyText()).toContain("Staged 1 entry.");
    expect(staged()!.textContent).toContain("add ONLY (Secret)");
  });
});

describe("VariablesSection review and apply", () => {
  async function stageSiteName(extra: Parameters<typeof mockFetch>[0], props: Props = {}) {
    const api = await render(VARS, extra, props);
    await clickAsync(labelled("Edit SITE_NAME"));
    change(labelled("New value for SITE_NAME"), "New");
    await clickAsync(button("Stage", row("SITE_NAME")));
    return api;
  }

  it("shows a review failure as a notice and keeps the staged change", async () => {
    await stageSiteName([{ match: "/api/admin/env/apply", method: "POST", respond: { error: "Token rejected" }, status: 401 }]);
    await clickAsync(button("Review changes"));
    expect(bodyText()).toContain("Token rejected");
    expect(staged()).not.toBeNull();
    expect(button("Review changes").disabled).toBe(false);
  });

  it("reviews a dry run, then Back returns to the staged list", async () => {
    const { calls } = await stageSiteName([{ match: "/api/admin/env/apply", method: "POST", respond: { plan: plan() } }]);
    await clickAsync(button("Review changes"));
    expect(calls.find((c) => c.url.endsWith("/apply"))!.body).toEqual({ changes: [{ op: "set", name: "SITE_NAME", kind: "plain_text", value: "New" }], dryRun: true });
    expect(diff("SITE_NAME").textContent).toContain("~ SITE_NAME update · Text");
    expect(diff("SITE_NAME").textContent).toContain("Debate");
    expect(diff("SITE_NAME").textContent).toContain("New");
    await clickAsync(button("Back"));
    expect(document.querySelector("[data-testid=plan]")).toBeNull();
    expect(button("Review changes")).toBeTruthy();
  });

  it("applies without a rebuild, clears staging, reloads and tells the parent", async () => {
    const { calls, onApplied, onRebuild } = await stageSiteName([
      { match: "/api/admin/env/apply", method: "POST", respond: (call: FetchCall) => ((call.body as any).dryRun ? { plan: plan() } : { applied: 1, rebuild: null }) },
    ]);
    await clickAsync(button("Review changes"));
    await clickAsync(button("Apply"));
    await flush();
    const apply = calls.filter((c) => c.url.endsWith("/apply")).at(-1)!;
    expect(apply.body).toMatchObject({ confirmDelete: false, confirmProtected: false, rebuild: false });
    expect(bodyText()).toContain("Applied 1 change to the Worker.");
    expect(staged()).toBeNull();
    expect(onApplied).toHaveBeenCalledTimes(1);
    expect(onRebuild).not.toHaveBeenCalled();
    expect(calls.filter((c) => c.url.endsWith("/vars"))).toHaveLength(2);
  });

  it("reports when nothing changed", async () => {
    const applied = 0;
    await stageSiteName([
      { match: "/api/admin/env/apply", method: "POST", respond: (call: FetchCall) => ((call.body as any).dryRun ? { plan: plan() } : { applied, rebuild: null }) },
    ]);
    await clickAsync(button("Review changes"));
    await clickAsync(button("Apply"));
    await flush();
    expect(bodyText()).toContain("Nothing to change: the Worker already has these values.");
  });

  it("applies and rebuilds, handing the run to the parent; Apply and rebuild needs a GitHub token", async () => {
    const run = { run: { id: 1, status: "queued", conclusion: null, url: "u", createdAt: "x", sha: null }, error: null };
    const { calls, onRebuild } = await stageSiteName([
      { match: "/api/admin/env/apply", method: "POST", respond: (call: FetchCall) => ((call.body as any).dryRun ? { plan: plan({ needsRebuild: ["NEXT_PUBLIC_A", "NEXT_PUBLIC_B"] }) } : { applied: 2, rebuild: run }) },
    ]);
    await clickAsync(button("Review changes"));
    expect(bodyText()).toContain("NEXT_PUBLIC_A, NEXT_PUBLIC_B are inlined into the browser bundle");
    await clickAsync(button("Apply and rebuild"));
    await flush();
    expect(calls.filter((c) => c.url.endsWith("/apply")).at(-1)!.body).toMatchObject({ rebuild: true });
    expect(onRebuild).toHaveBeenCalledWith(run);
    expect(bodyText()).toContain("Applied 2 changes to the Worker.");
  });

  it("disables rebuild without a GitHub token and says why", async () => {
    await stageSiteName([{ match: "/api/admin/env/apply", method: "POST", respond: { plan: plan({ needsRebuild: ["NEXT_PUBLIC_A"] }) } }], { canRebuild: false });
    await clickAsync(button("Review changes"));
    expect(bodyText()).toContain("NEXT_PUBLIC_A is inlined");
    const rebuild = button("Apply and rebuild");
    expect(rebuild.disabled).toBe(true);
    expect(rebuild.title).toBe("Save the GitHub token to rebuild");
    expect(button("Apply").disabled).toBe(false);
  });

  it("shows an apply failure and keeps the plan open", async () => {
    await stageSiteName([
      { match: "/api/admin/env/apply", method: "POST", respond: (call: FetchCall) => ((call.body as any).dryRun ? jsonResponse({ plan: plan() }) : jsonResponse({ error: "Cloudflare 500" }, 500)) },
    ]);
    await clickAsync(button("Review changes"));
    await clickAsync(button("Apply"));
    await flush();
    expect(bodyText()).toContain("Cloudflare 500");
    expect(document.querySelector("[data-testid=plan]")).not.toBeNull();
    expect(staged()).not.toBeNull();
  });

  it("gates Apply on the delete confirmation, naming what will be lost", async () => {
    const deletePlan = plan({
      hasDeletes: true,
      entries: [
        entry({ name: "SITE_NAME", action: "delete", kind: null, before: "Debate", after: null }),
        entry({ name: "GONE", action: "delete", kind: null, before: null, after: null, missing: true }),
        entry({ name: "RESEND_API_KEY", action: "delete", kind: null, previousKind: "secret_text", before: null, after: null }),
      ],
    });
    await render(VARS, [{ match: "/api/admin/env/apply", method: "POST", respond: { plan: deletePlan } }]);
    await clickAsync(labelled("Delete SITE_NAME"));
    await clickAsync(button("Review changes"));
    expect(button("Apply").disabled).toBe(true);
    expect(bodyText()).toContain("Yes, delete SITE_NAME, RESEND_API_KEY: the Worker loses them immediately");
    expect(diff("SITE_NAME").textContent).toContain("was Debate");
    expect(diff("GONE").textContent).toContain("Not present on the Worker; nothing to delete.");
    expect(diff("RESEND_API_KEY").textContent).toContain("value hidden");
    toggle(document.querySelector("[data-testid=plan] input[type=checkbox]") as HTMLInputElement);
    expect(button("Apply").disabled).toBe(false);
  });

  it("uses singular wording when exactly one variable is deleted", async () => {
    const onePlan = plan({ hasDeletes: true, entries: [entry({ action: "delete", kind: null, before: "Debate", after: null })] });
    await render(VARS, [{ match: "/api/admin/env/apply", method: "POST", respond: { plan: onePlan } }]);
    await clickAsync(labelled("Delete SITE_NAME"));
    await clickAsync(button("Review changes"));
    expect(bodyText()).toContain("the Worker loses it immediately");
  });

  it("requires acknowledging protected variables, listing why each is protected, and sends the confirmation", async () => {
    const protectedPlan = plan({
      hasProtected: true,
      warnings: ["ADMIN_EMAIL controls who is admin"],
      entries: [entry({ name: "ADMIN_EMAIL", protected: true, warnings: ["Changing this locks you out"] }), entry({ name: "SITE_NAME", protected: false, action: "unchanged" })],
    });
    const { calls } = await render(VARS, [
      { match: "/api/admin/env/apply", method: "POST", respond: (call: FetchCall) => ((call.body as any).dryRun ? { plan: protectedPlan } : { applied: 1, rebuild: null }) },
    ]);
    await clickAsync(labelled("Edit ADMIN_EMAIL"));
    change(labelled("New value for ADMIN_EMAIL"), "x@y.z");
    await clickAsync(button("Stage", row("ADMIN_EMAIL")));
    await clickAsync(button("Review changes"));
    expect(bodyText()).toContain("Protected variables are in this change");
    expect(bodyText()).toContain("ADMIN_EMAIL: The hardcoded admin.");
    expect(bodyText()).toContain("ADMIN_EMAIL controls who is admin");
    expect(diff("ADMIN_EMAIL").textContent).toContain("Changing this locks you out");
    expect(diff("ADMIN_EMAIL").textContent).toContain("protected");
    expect(button("Apply").disabled).toBe(true);
    toggle(document.querySelector("[data-testid=plan] [role=alert] input[type=checkbox]") as HTMLInputElement);
    expect(button("Apply").disabled).toBe(false);
    await clickAsync(button("Apply"));
    await flush();
    expect(calls.filter((c) => c.url.endsWith("/apply")).at(-1)!.body).toMatchObject({ confirmProtected: true, confirmDelete: false });
  });

  it("describes kind changes and added values in the diff", async () => {
    const kinds = plan({
      entries: [
        entry({ name: "A", action: "update", kind: "secret_text", previousKind: "plain_text", before: "old", after: null }),
        entry({ name: "B", action: "add", kind: "json", previousKind: null, before: null, after: '{"x":1}' }),
        entry({ name: "C", action: "unchanged", kind: "plain_text", previousKind: "plain_text", before: "same", after: "same" }),
      ],
    });
    await render(VARS, [{ match: "/api/admin/env/apply", method: "POST", respond: { plan: kinds } }]);
    await clickAsync(labelled("Delete SITE_NAME"));
    await clickAsync(button("Review changes"));
    expect(diff("A").textContent).toContain("update · Secret (was Text)");
    expect(diff("A").textContent).toContain("value hidden");
    expect(diff("B").textContent).toContain("+ B add · JSON");
    expect(diff("B").textContent).toContain('{"x":1}');
    expect(diff("C").textContent).toContain("= C unchanged");
  });
});
