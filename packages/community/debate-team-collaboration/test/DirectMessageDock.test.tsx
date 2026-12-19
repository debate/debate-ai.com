// @vitest-environment jsdom
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { DirectMessageDock } from "../src/panels/DirectMessageDock";
import { openDirectMessage } from "../src/lib/direct-messages";
import { user } from "./helpers/contacts";
import { flush, mount, type Mounted } from "./helpers/mount";

let view: Mounted;

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      new Response(JSON.stringify({ peer: user("alice"), online: false, messages: [] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    ),
  );
});

afterEach(async () => {
  vi.unstubAllGlobals();
  await view?.unmount();
});

describe("DirectMessageDock", () => {
  it("opens a mini window when openDirectMessage fires", async () => {
    view = await mount(createElement(DirectMessageDock, { enabled: true, meId: "me" }));
    expect(view.container.querySelector('[data-testid="direct-message-dock"]')).toBeNull();

    await flush(() => {
      openDirectMessage(user("alice"));
    });

    const dock = view.container.querySelector('[data-testid="direct-message-dock"]');
    expect(dock).toBeTruthy();
    expect(dock?.textContent).toContain("Alice");
    expect(view.container.querySelector('[data-peer-id="alice"]')).toBeTruthy();
  });
});
