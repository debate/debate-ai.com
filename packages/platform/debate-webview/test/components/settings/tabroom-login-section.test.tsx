/** @vitest-environment jsdom */
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { TabroomLoginSection, type UserTabroomLoginStatus } from "../../../src/components/settings/sections/TabroomLoginSection";
import {
  bodyText,
  button,
  change,
  cleanup,
  clickAsync,
  flush,
  installDomShims,
  mockFetch,
  mount,
  submit,
} from "../../helpers/dom";
import type { FetchCall } from "../../helpers/dom";

const ENDPOINT = "/api/settings/tabroom";

function status(over: Partial<UserTabroomLoginStatus> = {}): UserTabroomLoginStatus {
  return {
    configured: false,
    email: null,
    connected: false,
    lastLoginAt: null,
    expiresAt: null,
    lastError: null,
    lastFailureAt: null,
    updatedAt: null,
    ...over,
  };
}

const field = (id: string) => document.getElementById(id) as HTMLInputElement;

beforeAll(installDomShims);
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("TabroomLoginSection", () => {
  it("asks a signed-out visitor to sign in", async () => {
    mount(<TabroomLoginSection signedIn={false} />);
    await flush();
    expect(bodyText()).toContain("Sign in");
    expect(document.querySelector("a[href='/login']")).not.toBeNull();
    expect(document.querySelector("form")).toBeNull();
  });

  it("loads status and saves a login without echoing the password", async () => {
    const posts: unknown[] = [];
    const { calls } = mockFetch([
      { method: "GET", match: ENDPOINT, respond: { status: status() } },
      {
        method: "POST",
        match: ENDPOINT,
        respond: (call: FetchCall) => {
          posts.push(call.body);
          return { ok: true, status: status({ configured: true, connected: true, email: "judge@example.com" }) };
        },
      },
    ]);
    mount(<TabroomLoginSection signedIn />);
    await flush();
    expect(bodyText()).toContain("Not saved");

    change(field("tabroom-login-email"), "judge@example.com");
    change(field("tabroom-login-password"), "s3cret");
    await submit(document.querySelector("form")!);
    await flush();

    expect(posts).toEqual([{ email: "judge@example.com", password: "s3cret" }]);
    expect(calls.find((c) => c.method === "POST")!.init!.credentials).toBe("include");
    expect(field("tabroom-login-password").value).toBe("");
    expect(bodyText()).toContain("Password set");
    expect(bodyText()).toContain("judge@example.com");
    expect(bodyText()).not.toContain("s3cret");
  });

  it("clears a saved login", async () => {
    mockFetch([
      {
        method: "GET",
        match: ENDPOINT,
        respond: { status: status({ configured: true, connected: true, email: "judge@example.com" }) },
      },
      { method: "DELETE", match: ENDPOINT, respond: { ok: true, status: status() } },
    ]);
    mount(<TabroomLoginSection signedIn />);
    await flush();
    expect(bodyText()).toContain("Password set");
    await clickAsync(button("Clear"));
    await flush();
    expect(bodyText()).toContain("Not saved");
    expect(bodyText()).toContain("Tabroom login removed");
  });
});
