/** @vitest-environment jsdom */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({ debug: vi.fn() }));
vi.mock("../../../../src/lib/debug-log", () => ({ debugLog: mocks.debug }));

import { configureHost } from "../../../../src/host/config";
import { ServiceWorkerRegistrar } from "../../../../src/components/layout/providers/ServiceWorkerRegistrar";
import { cleanup, flush, installDomShims, mount } from "../../../helpers/dom";

const register = vi.fn();
const originalLocation = window.location;

function setHostname(hostname: string) {
  Object.defineProperty(window, "location", { configurable: true, value: { ...originalLocation, hostname } });
}

beforeAll(() => installDomShims());
beforeEach(() => {
  configureHost({});
  register.mockResolvedValue({ scope: "/" });
  Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: { register } });
  setHostname("debate-ai.com");
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  Object.defineProperty(window, "location", { configurable: true, value: originalLocation });
  configureHost({});
});

describe("ServiceWorkerRegistrar", () => {
  it("renders nothing and registers the root service worker", async () => {
    const view = mount(<ServiceWorkerRegistrar />);
    await flush();
    expect(view.container.innerHTML).toBe("");
    expect(register).toHaveBeenCalledWith("/service-worker.js");
    expect(mocks.debug).toHaveBeenCalledWith("Service Worker registered:", { scope: "/" });
  });

  it("does nothing for a host that does not serve the worker", async () => {
    configureHost({ serviceWorker: false });
    mount(<ServiceWorkerRegistrar />);
    await flush();
    expect(register).not.toHaveBeenCalled();
  });

  it("does nothing on localhost", async () => {
    setHostname("localhost");
    mount(<ServiceWorkerRegistrar />);
    await flush();
    expect(register).not.toHaveBeenCalled();
  });

  it("logs and gives up when the browser has no service worker support", async () => {
    // `"serviceWorker" in navigator` must be false, so the property is removed.
    delete (navigator as unknown as Record<string, unknown>).serviceWorker;
    mount(<ServiceWorkerRegistrar />);
    await flush();
    expect(mocks.debug).toHaveBeenCalledWith("Service Worker not supported");
  });

  it("reports a registration failure without throwing", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    register.mockRejectedValue(new Error("blocked"));
    mount(<ServiceWorkerRegistrar />);
    await flush();
    expect(error).toHaveBeenCalledWith("Service Worker registration failed:", expect.any(Error));
  });
});
