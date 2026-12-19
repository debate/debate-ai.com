/** @vitest-environment jsdom */
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { ServiceLoginsPanel, type ServiceLoginStatus } from "../../../src/components/admin/data/ServiceLoginsPanel";
import {
  bodyText,
  button,
  change,
  cleanup,
  clickAsync,
  flush,
  installDomShims,
  jsonResponse,
  mockFetch,
  mount,
  submit,
} from "../../helpers/dom";
import type { FetchCall } from "../../helpers/dom";

const ENDPOINT = "/api/admin/service-logins";

function status(over: Partial<ServiceLoginStatus> = {}): ServiceLoginStatus {
  return {
    service: "tabroom",
    label: "Tabroom",
    configured: false,
    username: null,
    connected: false,
    lastLoginAt: null,
    expiresAt: null,
    lastError: null,
    lastFailureAt: null,
    retryAt: null,
    envFallback: false,
    updatedAt: null,
    updatedBy: null,
    ...over,
  };
}

const field = (id: string) => document.getElementById(id) as HTMLInputElement;
const card = (service: string) => document.getElementById(`service-login-${service}`)!;

beforeAll(installDomShims);
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("ServiceLoginsPanel loading", () => {
  it("shows Loading… until the list arrives", async () => {
    mockFetch([{ method: "GET", match: ENDPOINT, respond: { services: [status()] } }]);
    mount(<ServiceLoginsPanel />);
    expect(bodyText()).toBe("Loading…");
    await flush();
    expect(card("tabroom")).not.toBeNull();
  });

  it("shows the server's error, or a fallback message", async () => {
    mockFetch([{ method: "GET", match: ENDPOINT, respond: { error: "Forbidden" }, status: 403 }]);
    mount(<ServiceLoginsPanel />);
    await flush();
    expect(bodyText()).toBe("Forbidden");
    cleanup();

    mockFetch([{ method: "GET", match: ENDPOINT, respond: new Response("oops", { status: 500 }) }]);
    mount(<ServiceLoginsPanel />);
    await flush();
    expect(bodyText()).toBe("Could not load the service logins.");
    cleanup();

    globalThis.fetch = vi.fn(async () => {
      throw new Error("offline");
    }) as unknown as typeof fetch;
    mount(<ServiceLoginsPanel />);
    await flush();
    expect(bodyText()).toBe("offline");
  });

  it("renders nothing for an empty or missing services list", async () => {
    mockFetch([{ method: "GET", match: ENDPOINT, respond: {} }]);
    mount(<ServiceLoginsPanel />);
    await flush();
    expect(bodyText()).toBe("");
  });

  it("does not update state when unmounted before the response", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    mockFetch([{ method: "GET", match: ENDPOINT, respond: { services: [status()] } }]);
    const m = mount(<ServiceLoginsPanel />);
    m.unmount();
    await flush();
    expect(errors).not.toHaveBeenCalled();
  });
});

describe("ServiceLoginsPanel status display", () => {
  async function render(...services: ServiceLoginStatus[]) {
    mockFetch([{ method: "GET", match: ENDPOINT, respond: { services } }]);
    mount(<ServiceLoginsPanel />);
    await flush();
  }

  it("picks the badge from configured/connected/error/env state", async () => {
    await render(
      status({ service: "tabroom", label: "Tabroom", configured: true, connected: true, username: "me@x.test" }),
      status({ service: "opencaselist", label: "openCaselist", configured: true, lastError: "bad password" }),
    );
    expect(card("tabroom").textContent).toContain("Connected");
    expect(card("opencaselist").textContent).toContain("Login failing");
    cleanup();

    await render(
      status({ configured: true }),
      status({ service: "opencaselist", label: "openCaselist", envFallback: true }),
    );
    expect(card("tabroom").textContent).toContain("Not signed in yet");
    expect(card("opencaselist").textContent).toContain("Using env secret");
    cleanup();

    await render(status());
    expect(card("tabroom").textContent).toContain("Not set up");
  });

  it("describes each service and shows account, login times and expiry", async () => {
    const lastLoginAt = Date.UTC(2026, 0, 2, 3, 4, 5);
    await render(
      status({ configured: true, connected: true, username: "me@x.test", lastLoginAt }),
      status({ service: "opencaselist", label: "openCaselist", configured: true, username: "caselist", expiresAt: lastLoginAt + 86_400_000 }),
    );
    const tabroom = card("tabroom").textContent!;
    expect(tabroom).toContain("TABROOM_API_KEY");
    expect(tabroom).toContain("me@x.test");
    expect(tabroom).toContain(new Date(lastLoginAt).toLocaleString());
    expect(tabroom).toContain("When Tabroom rejects it");
    const caselist = card("opencaselist").textContent!;
    expect(caselist).toContain("CASELIST_USERNAME");
    expect(caselist).toContain(new Date(lastLoginAt + 86_400_000).toLocaleString());
    expect(caselist).not.toContain("Next automatic login");
  });

  it("shows dashes for unset values, the retry time, and the last failure", async () => {
    const failedAt = Date.UTC(2026, 5, 1, 12);
    const retryAt = failedAt + 3_600_000;
    await render(status({ configured: true, lastError: "Tabroom said no", lastFailureAt: failedAt, retryAt }));
    const text = card("tabroom").textContent!;
    expect(text).toContain("Next automatic login");
    expect(text).toContain(new Date(retryAt).toLocaleString());
    expect(text).toContain(`Last login failed (${new Date(failedAt).toLocaleString()}): Tabroom said no`);
    expect(card("tabroom").querySelector("[role=alert]")).not.toBeNull();
    cleanup();

    await render(status());
    expect(card("tabroom").querySelector("dl")!.textContent).toBe("Account—Last login—Expires—");
    cleanup();

    await render(status({ configured: true, lastError: "x" }));
    expect(card("tabroom").textContent).toContain("Last login failed: x");
  });

  it("offers Sign in again and Remove only for a configured login", async () => {
    await render(status(), status({ service: "opencaselist", label: "openCaselist", configured: true }));
    const unconfigured = card("tabroom");
    expect(unconfigured.textContent).not.toContain("Sign in again");
    expect(unconfigured.textContent).not.toContain("Remove");
    expect(card("opencaselist").textContent).toContain("Sign in again");
    expect(field("opencaselist-password").placeholder).toBe("Saved — enter a new one to replace it");
    expect(field("tabroom-password").placeholder).toBe("");
  });

  it("prefills the saved username", async () => {
    await render(status({ configured: true, username: "saved@x.test" }));
    expect(field("tabroom-username").value).toBe("saved@x.test");
  });
});

describe("ServiceLoginsPanel actions", () => {
  const LISTED = status({ configured: true, username: "old@x.test", lastError: "stale error" });

  it("keeps Save disabled until both username and password are filled", async () => {
    mockFetch([{ method: "GET", match: ENDPOINT, respond: { services: [status()] } }]);
    mount(<ServiceLoginsPanel />);
    await flush();
    const save = () => button("Save and sign in");
    expect(save().disabled).toBe(true);
    change(field("tabroom-username"), "   ");
    change(field("tabroom-password"), "pw");
    expect(save().disabled).toBe(true);
    change(field("tabroom-username"), "me@x.test");
    expect(save().disabled).toBe(false);
  });

  it("saves credentials, applies the returned status, clears the password and confirms", async () => {
    const posts: any[] = [];
    const { calls } = mockFetch([
      { method: "GET", match: ENDPOINT, respond: { services: [LISTED, status({ service: "opencaselist", label: "openCaselist" })] } },
      {
        method: "POST",
        match: ENDPOINT,
        respond: (call: FetchCall) => {
          posts.push(call.body);
          return { status: status({ configured: true, connected: true, username: "me@x.test" }) };
        },
      },
    ]);
    mount(<ServiceLoginsPanel />);
    await flush();
    change(field("tabroom-username"), "me@x.test");
    change(field("tabroom-password"), "s3cret");
    submit(card("tabroom").querySelector("form")!);
    await flush();

    expect(posts).toEqual([{ service: "tabroom", username: "me@x.test", password: "s3cret" }]);
    expect(calls.find((c) => c.method === "POST")!.init!.credentials).toBe("include");
    expect(field("tabroom-password").value).toBe("");
    const text = card("tabroom").textContent!;
    expect(text).toContain("Signed in to Tabroom.");
    expect(text).toContain("Connected");
    expect(text).not.toContain("stale error");
    // The other service is untouched.
    expect(card("opencaselist").textContent).toContain("Not set up");
  });

  it("shows the server's error on a failed login but still applies the status it returns", async () => {
    mockFetch([
      { method: "GET", match: ENDPOINT, respond: { services: [status()] } },
      {
        method: "POST",
        match: ENDPOINT,
        respond: { error: "Tabroom rejected the login", status: status({ configured: true, lastError: "Tabroom rejected the login" }) },
        status: 401,
      },
    ]);
    mount(<ServiceLoginsPanel />);
    await flush();
    change(field("tabroom-username"), "me@x.test");
    change(field("tabroom-password"), "bad");
    await clickAsync(button("Save and sign in"));
    const text = card("tabroom").textContent!;
    expect(text).toContain("Login failing");
    expect(card("tabroom").querySelectorAll("p.text-destructive")[0].textContent).toContain("Tabroom rejected the login");
    expect(text).not.toContain("Signed in to");
    expect(field("tabroom-password").value).toBe("");
    expect(button("Save and sign in")).toBeTruthy();
  });

  it("uses a generic message when the failure has no body", async () => {
    mockFetch([
      { method: "GET", match: ENDPOINT, respond: { services: [status()] } },
      { method: "POST", match: ENDPOINT, respond: new Response("<html>", { status: 500 }) },
    ]);
    mount(<ServiceLoginsPanel />);
    await flush();
    change(field("tabroom-username"), "me@x.test");
    change(field("tabroom-password"), "pw");
    await clickAsync(button("Save and sign in"));
    expect(card("tabroom").textContent).toContain("The request failed.");
  });

  it("shows a thrown network error and re-enables the buttons", async () => {
    globalThis.fetch = vi.fn(async (_u: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === "POST") throw new Error("network down");
      return jsonResponse({ services: [LISTED] });
    }) as unknown as typeof fetch;
    mount(<ServiceLoginsPanel />);
    await flush();
    await clickAsync(button("Sign in again"));
    expect(card("tabroom").textContent).toContain("network down");
    expect(button("Sign in again").disabled).toBe(false);
    expect(button("Remove").disabled).toBe(false);
  });

  it("signs in again with the stored login and disables the buttons while it runs", async () => {
    let release!: (r: Response) => void;
    const bodies: unknown[] = [];
    globalThis.fetch = vi.fn(async (_u: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === "POST") {
        bodies.push(JSON.parse(init.body as string));
        return new Promise<Response>((resolve) => (release = resolve));
      }
      return jsonResponse({ services: [LISTED] });
    }) as unknown as typeof fetch;
    mount(<ServiceLoginsPanel />);
    await flush();
    await clickAsync(button("Sign in again"));
    expect(card("tabroom").textContent).toContain("Signing in…");
    expect(button("Signing in…", card("tabroom")).disabled).toBe(true);
    expect(button("Remove").disabled).toBe(true);
    expect(button("Save and sign in").disabled).toBe(true);
    const { act } = await import("react");
    await act(async () => release(jsonResponse({ status: status({ configured: true, connected: true, username: "old@x.test" }) })));
    await flush();
    expect(bodies).toEqual([{ service: "tabroom", action: "signin" }]);
    expect(card("tabroom").textContent).toContain("Signed in to Tabroom.");
    expect(card("tabroom").textContent).toContain("Connected");
  });

  it("removes a login with DELETE, clears the username and reports Removed.", async () => {
    const { calls } = mockFetch([
      { method: "GET", match: ENDPOINT, respond: { services: [LISTED] } },
      { method: "DELETE", match: ENDPOINT, respond: { status: status({ envFallback: true }) } },
    ]);
    mount(<ServiceLoginsPanel />);
    await flush();
    await clickAsync(button("Remove"));
    const del = calls.find((c) => c.method === "DELETE")!;
    expect(del.url).toBe(`${ENDPOINT}?service=tabroom`);
    expect(del.init!.credentials).toBe("include");
    expect(field("tabroom-username").value).toBe("");
    const text = card("tabroom").textContent!;
    expect(text).toContain("Removed.");
    expect(text).toContain("Using env secret");
    expect(text).not.toContain("Sign in again");
  });

  it("targets the right service for each card", async () => {
    const { calls } = mockFetch([
      {
        method: "GET",
        match: ENDPOINT,
        respond: { services: [status({ configured: true }), status({ service: "opencaselist", label: "openCaselist", configured: true })] },
      },
      { method: "DELETE", match: ENDPOINT, respond: {} },
    ]);
    mount(<ServiceLoginsPanel />);
    await flush();
    await clickAsync(button("Remove", card("opencaselist")));
    expect(calls.find((c) => c.method === "DELETE")!.url).toBe(`${ENDPOINT}?service=opencaselist`);
    expect(card("opencaselist").textContent).toContain("Removed.");
  });
});
