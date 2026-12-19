import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({
  values: {} as Record<string, boolean>,
  set: vi.fn(),
  tourRunning: false,
  choice: "reference" as string | null,
  prompt: vi.fn(),
  openReference: vi.fn(),
}));

vi.mock("../src/editor/settings", () => ({
  settings: {
    get: (key: string) => mocks.values[key] ?? false,
    set: (key: string, value: boolean) => {
      mocks.values[key] = value;
      mocks.set(key, value);
    },
  },
}));
vi.mock("../src/editor/ui-tour", () => ({ isUiTourRunning: () => mocks.tourRunning }));
vi.mock("../src/editor/text-prompt", () => ({
  promptForRouteChoice: (opts: unknown) => {
    mocks.prompt(opts);
    return Promise.resolve(mocks.choice);
  },
}));
vi.mock("../src/editor/reference-ui", () => ({ openReference: mocks.openReference }));

describe("maybeShowVerbatimNudge", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
    mocks.values = { hasSeenUiTour: true };
    mocks.set.mockClear();
    mocks.prompt.mockClear();
    mocks.openReference.mockClear();
    mocks.tourRunning = false;
    mocks.choice = "reference";
  });
  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = "";
  });

  async function start() {
    const mod = await import("../src/editor/verbatim-nudge");
    mod.maybeShowVerbatimNudge();
    mod.maybeShowVerbatimNudge();
    return mod;
  }

  it("waits for a document, then offers the reference once and opens it on accept", async () => {
    await start();
    vi.advanceTimersByTime(4000);
    expect(mocks.prompt).not.toHaveBeenCalled();
    const pm = document.createElement("div");
    pm.className = "ProseMirror";
    document.body.appendChild(pm);
    vi.advanceTimersByTime(2000);
    expect(mocks.set).toHaveBeenCalledWith("hasSeenVerbatimNudge", true);
    expect(mocks.prompt).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(10_000);
    expect(mocks.prompt).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => expect(mocks.openReference).toHaveBeenCalledTimes(1));
  });

  it("does not open the reference when the offer is declined", async () => {
    mocks.choice = null;
    await start();
    document.body.innerHTML = '<div class="ProseMirror"></div>';
    vi.advanceTimersByTime(2000);
    await vi.advanceTimersByTimeAsync(100);
    expect(mocks.prompt).toHaveBeenCalledTimes(1);
    expect(mocks.openReference).not.toHaveBeenCalled();
  });

  it("holds off while the tour is running and while the profile has not been offered it", async () => {
    document.body.innerHTML = '<div class="ProseMirror"></div>';
    mocks.tourRunning = true;
    await start();
    vi.advanceTimersByTime(6000);
    expect(mocks.prompt).not.toHaveBeenCalled();
    mocks.tourRunning = false;
    mocks.values["hasSeenUiTour"] = false;
    vi.advanceTimersByTime(4000);
    expect(mocks.prompt).not.toHaveBeenCalled();
    mocks.values["hasSeenUiTour"] = true;
    vi.advanceTimersByTime(2000);
    expect(mocks.prompt).toHaveBeenCalledTimes(1);
  });

  it("stops polling once the nudge was seen elsewhere", async () => {
    await start();
    mocks.values["hasSeenVerbatimNudge"] = true;
    vi.advanceTimersByTime(2000);
    document.body.innerHTML = '<div class="ProseMirror"></div>';
    mocks.values["hasSeenVerbatimNudge"] = false;
    vi.advanceTimersByTime(10_000);
    expect(mocks.prompt).not.toHaveBeenCalled();
  });

  it("gives up after the maximum number of polls", async () => {
    await start();
    vi.advanceTimersByTime(2000 * 151);
    document.body.innerHTML = '<div class="ProseMirror"></div>';
    vi.advanceTimersByTime(10_000);
    expect(mocks.prompt).not.toHaveBeenCalled();
  });
});
