import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { __resetNoticesForTests, noticeCount, wireStatusNotices } from "../src/editor/status-notices.js";
import { recoverRelayCredentials } from "../src/editor/pairing/pairing-wiring.js";
import { __resetAccountSyncForTests } from "../src/editor/collab/account-sync.js";

describe("pairing wiring — relay rejected credentials", () => {
  beforeEach(() => {
    document.body.innerHTML = '<button id="notice-chip" hidden></button>';
    wireStatusNotices();
    __resetNoticesForTests();
    __resetAccountSyncForTests();
  });

  afterEach(() => {
    __resetNoticesForTests();
    __resetAccountSyncForTests();
    vi.unstubAllGlobals();
    document.body.innerHTML = "";
  });

  it("refreshes the signed-in account and does not surface the rejection", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ signedIn: true, email: "ada@example.com", name: "Ada" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    recoverRelayCredentials();
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());

    expect(noticeCount()).toBe(0);
    expect(document.body.textContent).not.toContain("relay rejected your credentials");
    expect(document.querySelector(".pmd-toast")).toBeNull();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/collab-relay/account",
      expect.objectContaining({ credentials: "same-origin" }),
    );
  });

  it("stays silent when the credential refresh is repeated", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ signedIn: false }), { status: 401 })),
    );
    recoverRelayCredentials();
    recoverRelayCredentials();
    await Promise.resolve();
    expect(noticeCount()).toBe(0);
    expect(document.body.textContent).not.toContain("relay rejected your credentials");
  });
});
