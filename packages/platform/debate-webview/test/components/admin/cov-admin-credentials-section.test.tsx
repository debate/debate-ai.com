/** @vitest-environment jsdom */
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { CredentialsSection } from "../../../src/components/admin/env/CredentialsSection";
import { api, type EnvStatus } from "../../../src/components/admin/env/api";
import { bodyText, button, change, cleanup, clickAsync, flush, installDomShims, jsonResponse, mockFetch, mount, submit } from "../../helpers/dom";

function status(over: { cloudflare?: Partial<EnvStatus["cloudflare"]>; github?: Partial<EnvStatus["github"]> } = {}): EnvStatus {
  return {
    cloudflare: { set: true, endsIn: "1234", unreadable: false, updatedAt: Date.UTC(2026, 0, 2), updatedBy: "admin@example.com", accountId: "acct", script: "worker", ...over.cloudflare },
    github: { set: true, endsIn: "wxyz", unreadable: false, updatedAt: null, updatedBy: null, owner: "o", repo: "r", branch: "main", workflow: "deploy.yml", wranglerPath: "w.jsonc", ...over.github },
  };
}

const input = (id: string) => document.getElementById(id) as HTMLInputElement;
const card = (id: string) => document.getElementById(id)!;

function render(initial: EnvStatus = status()) {
  const onStatus = vi.fn();
  mount(<CredentialsSection status={initial} onStatus={onStatus} />);
  return onStatus;
}

beforeAll(installDomShims);
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("api()", () => {
  it("sends credentials and a JSON content type only with a body", async () => {
    const { calls } = mockFetch([{ match: "/api/admin/env/x", respond: { ok: true } }]);
    await api("/x");
    await api("/x", { method: "POST", body: "{}" });
    expect(calls[0].init!.credentials).toBe("include");
    expect(calls[0].init!.headers).toBeUndefined();
    expect(calls[1].init!.headers).toEqual({ "Content-Type": "application/json" });
  });

  it("throws the route's error, with the parsed body attached, or a status fallback", async () => {
    mockFetch([{ match: "/api/admin/env/a", respond: { error: "Nope", extra: 1 }, status: 400 }, { match: "/api/admin/env/b", respond: new Response("<html>", { status: 502 }) }]);
    await expect(api("/a")).rejects.toMatchObject({ message: "Nope", data: { error: "Nope", extra: 1 } });
    await expect(api("/b")).rejects.toThrow("The request failed (502).");
  });
});

describe("CredentialsSection badges and descriptions", () => {
  it("shows set, unreadable and not-set states", () => {
    render(status({ cloudflare: { set: false, endsIn: "" }, github: { unreadable: true } }));
    expect(card("env-cloudflare").textContent).toContain("Not set");
    expect(card("env-github").textContent).toContain("Unreadable: enter it again");
    expect(button("Test connection", card("env-cloudflare")).disabled).toBe(true);
    expect(card("env-cloudflare").textContent).not.toContain("Remove");
    expect(input("cf-token").placeholder).toBe("");
  });

  it("shows who last updated, and omits it when never updated", () => {
    render();
    expect(card("env-cloudflare").textContent).toContain(`Updated ${new Date(Date.UTC(2026, 0, 2)).toLocaleString()} by admin@example.com.`);
    expect(card("env-github").textContent).not.toContain("Updated");
    cleanup();
    render(status({ cloudflare: { updatedBy: null } }));
    expect(card("env-cloudflare").textContent).toContain("Updated ");
    expect(card("env-cloudflare").textContent).not.toContain(" by ");
  });

  it("prefills the non-secret fields from the saved status", () => {
    render();
    expect(input("cf-account").value).toBe("acct");
    expect(input("cf-script").value).toBe("worker");
    expect(input("gh-owner").value).toBe("o");
    expect(input("gh-repo").value).toBe("r");
    expect(input("gh-branch").value).toBe("main");
    expect(input("gh-workflow").value).toBe("deploy.yml");
    expect(input("cf-token").value).toBe("");
    expect(input("gh-token").placeholder).toBe("Saved — enter a new one to replace it");
  });
});

describe("CredentialsSection actions", () => {
  it("saves GitHub settings, clears only the token and reports the new status", async () => {
    const next = status({ github: { endsIn: "new1" } });
    const { calls } = mockFetch([{ match: "/api/admin/env/credentials", method: "POST", respond: { ok: true, status: next } }]);
    const onStatus = render();
    change(input("gh-token"), "ghp_secret");
    change(input("gh-branch"), "release");
    await clickAsync(button("Save GitHub"));
    expect(calls[0].body).toEqual({ githubToken: "ghp_secret", owner: "o", repo: "r", branch: "release", workflow: "deploy.yml" });
    expect(onStatus).toHaveBeenCalledWith(next);
    expect(input("gh-token").value).toBe("");
    expect(input("gh-branch").value).toBe("release");
    expect(card("env-github").textContent).toContain("Saved.");
    expect(card("env-cloudflare").textContent).not.toContain("Saved.");
  });

  it("shows Saving… and disables every action while saving", async () => {
    let release!: (r: Response) => void;
    globalThis.fetch = vi.fn(() => new Promise<Response>((resolve) => (release = resolve))) as unknown as typeof fetch;
    render();
    submit(card("env-cloudflare").querySelector("form")!);
    await flush(1);
    expect(button("Saving…").disabled).toBe(true);
    expect(button("Save GitHub").disabled).toBe(true);
    expect(button("Test connection", card("env-github")).disabled).toBe(true);
    const { act } = await import("react");
    await act(async () => release(jsonResponse({ status: status() })));
    await flush();
    expect(button("Save Cloudflare").disabled).toBe(false);
  });

  it("removes a credential with DELETE and reports Removed.", async () => {
    const after = status({ github: { set: false, endsIn: "" } });
    const { calls } = mockFetch([{ match: "/api/admin/env/credentials?which=github", method: "DELETE", respond: { status: after } }]);
    const onStatus = render();
    await clickAsync(button("Remove", card("env-github")));
    expect(calls[0].url).toBe("/api/admin/env/credentials?which=github");
    expect(onStatus).toHaveBeenCalledWith(after);
    expect(card("env-github").textContent).toContain("Removed.");
    cleanup();

    const cf = mockFetch([{ match: "/api/admin/env/credentials?which=cloudflare", method: "DELETE", respond: { status: after } }]);
    render();
    await clickAsync(button("Remove", card("env-cloudflare")));
    expect(cf.calls[0].url).toContain("which=cloudflare");
  });

  it("shows errors from save and remove as alerts without calling onStatus", async () => {
    mockFetch([
      { match: "/api/admin/env/credentials", method: "POST", respond: { error: "Token invalid" }, status: 400 },
      { match: "/api/admin/env/credentials", method: "DELETE", respond: new Response("x", { status: 500 }) },
    ]);
    const onStatus = render();
    await clickAsync(button("Save Cloudflare"));
    expect(card("env-cloudflare").querySelector("[role=alert]")!.textContent).toBe("Token invalid");
    await clickAsync(button("Remove", card("env-github")));
    expect(card("env-github").querySelector("[role=alert]")!.textContent).toBe("The request failed (500).");
    expect(onStatus).not.toHaveBeenCalled();
  });

  it("runs a GitHub connection test and renders each check, missing permissions and requirements", async () => {
    const result = {
      target: "github",
      ok: false,
      checks: [
        { name: "Token", ok: true, detail: "valid" },
        { name: "Workflow", ok: false, detail: "not found" },
        { name: "Branch", ok: null, detail: "skipped" },
      ],
      missing: ["Actions: write"],
      required: ["Actions: write", "Contents: read"],
    };
    const { calls } = mockFetch([{ match: "/api/admin/env/test", method: "POST", respond: result }]);
    render();
    await clickAsync(button("Test connection", card("env-github")));
    expect(calls[0].body).toEqual({ target: "github" });
    const box = document.querySelector("[data-testid=test-github]")!;
    expect(box.textContent).toContain("Connection problems found.");
    expect([...box.querySelectorAll("li")].slice(0, 3).map((li) => li.textContent!.slice(0, 1))).toEqual(["✓", "✗", "•"]);
    expect(box.textContent).toContain("Workflow — not found");
    expect(box.querySelector("[role=alert]")!.textContent).toContain("Actions: write");
    expect(box.querySelector("details")!.textContent).toContain("Contents: read");
  });

  it("shows a passing test without a missing-permissions block, and a new test clears the old one", async () => {
    let ok = true;
    mockFetch([
      {
        match: "/api/admin/env/test",
        method: "POST",
        respond: () => ({ target: "cloudflare", ok, checks: [{ name: "Token", ok, detail: "d" }], missing: [], required: ["Workers Scripts: edit"] }),
      },
    ]);
    render();
    await clickAsync(button("Test connection", card("env-cloudflare")));
    let box = document.querySelector("[data-testid=test-cloudflare]")!;
    expect(box.textContent).toContain("Connection works.");
    expect(box.querySelector("[role=alert]")).toBeNull();
    ok = false;
    await clickAsync(button("Test connection", card("env-cloudflare")));
    box = document.querySelector("[data-testid=test-cloudflare]")!;
    expect(box.textContent).toContain("Connection problems found.");
  });

  it("shows a failed test request as an error and no result box", async () => {
    mockFetch([{ match: "/api/admin/env/test", method: "POST", respond: { error: "Cloudflare unreachable" }, status: 502 }]);
    render();
    await clickAsync(button("Test connection", card("env-cloudflare")));
    expect(bodyText()).toContain("Cloudflare unreachable");
    expect(document.querySelector("[data-testid=test-cloudflare]")).toBeNull();
  });
});
