/** @vitest-environment jsdom */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({
  fetchSampleCards: vi.fn(),
  load: vi.fn(),
  clear: vi.fn(),
  has: vi.fn(),
}));

vi.mock("../../../src/lib/sample-data/sample-cards", () => ({ fetchSampleCards: mocks.fetchSampleCards }));
vi.mock("../../../src/lib/sample-data/workspace-sample-data", () => ({
  loadWorkspaceSampleData: mocks.load,
  clearWorkspaceSampleData: mocks.clear,
  hasWorkspaceSampleData: mocks.has,
}));

import { SampleDataBar } from "../../../src/components/hubs/SampleDataBar";
import { bodyText, button, click, cleanup, flush, installDomShims, mount } from "../../helpers/dom";

const CARDS = [{ tag: "t" }];

beforeAll(() => installDomShims());
beforeEach(() => {
  mocks.has.mockReturnValue(false);
  mocks.fetchSampleCards.mockResolvedValue(CARDS);
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("SampleDataBar", () => {
  it("offers to load sample data when none is present", async () => {
    mount(<SampleDataBar workspace="research" onChange={() => {}} />);
    await flush();
    expect(mocks.has).toHaveBeenCalledWith("research");
    expect(bodyText()).toContain("Try the workspace with sample data");
    expect(button("Load sample data").disabled).toBe(false);
  });

  it("offers to clear when sample data is already loaded", async () => {
    mocks.has.mockReturnValue(true);
    mount(<SampleDataBar workspace="coaching" onChange={() => {}} />);
    await flush();
    expect(mocks.has).toHaveBeenCalledWith("coaching");
    expect(bodyText()).toContain("Showing sample data built from real cards");
    expect(button("Clear sample data")).toBeTruthy();
  });

  it("fetches cards, seeds the workspace and tells the hub to remount", async () => {
    const onChange = vi.fn();
    mount(<SampleDataBar workspace="research" onChange={onChange} />);
    click(button("Load sample data"));
    await flush();
    expect(mocks.load).toHaveBeenCalledWith("research", CARDS);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(button("Clear sample data")).toBeTruthy();
  });

  it("shows 'Loading…' with the button disabled while the cards load", async () => {
    let finish!: (cards: unknown) => void;
    mocks.fetchSampleCards.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    mount(<SampleDataBar workspace="research" onChange={() => {}} />);
    click(button("Load sample data"));
    await flush(1);
    expect(button("Loading…").disabled).toBe(true);
    finish(CARDS);
    await flush();
    expect(button("Clear sample data")).toBeTruthy();
  });

  it("shows the error and stays loadable when the cards can't be fetched", async () => {
    mocks.fetchSampleCards.mockRejectedValue(new Error("The card database has no cards to sample yet."));
    const onChange = vi.fn();
    mount(<SampleDataBar workspace="research" onChange={onChange} />);
    click(button("Load sample data"));
    await flush();
    expect(bodyText()).toContain("The card database has no cards to sample yet.");
    expect(button("Load sample data").disabled).toBe(false);
    expect(mocks.load).not.toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("stringifies a non-Error failure", async () => {
    mocks.fetchSampleCards.mockRejectedValue("boom");
    mount(<SampleDataBar workspace="research" onChange={() => {}} />);
    click(button("Load sample data"));
    await flush();
    expect(bodyText()).toContain("boom");
  });

  it("reports a failure to seed the stores the same way and does not claim success", async () => {
    mocks.load.mockImplementation(() => {
      throw new Error("Storage full");
    });
    const onChange = vi.fn();
    mount(<SampleDataBar workspace="research" onChange={onChange} />);
    click(button("Load sample data"));
    await flush();
    expect(bodyText()).toContain("Storage full");
    expect(onChange).not.toHaveBeenCalled();
    expect(button("Load sample data")).toBeTruthy();
  });

  it("clears the sample, resets the message and tells the hub", async () => {
    mocks.has.mockReturnValue(true);
    const onChange = vi.fn();
    mount(<SampleDataBar workspace="coaching" onChange={onChange} />);
    await flush();
    click(button("Clear sample data"));
    expect(mocks.clear).toHaveBeenCalledWith("coaching");
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(bodyText()).toContain("Try the workspace with sample data");
    expect(button("Load sample data")).toBeTruthy();
  });

  it("re-checks when the workspace prop changes", async () => {
    const view = mount(<SampleDataBar workspace="research" onChange={() => {}} />);
    mocks.has.mockImplementation((workspace: string) => workspace === "coaching");
    view.rerender(<SampleDataBar workspace="coaching" onChange={() => {}} />);
    await flush();
    expect(button("Clear sample data")).toBeTruthy();
  });
});
