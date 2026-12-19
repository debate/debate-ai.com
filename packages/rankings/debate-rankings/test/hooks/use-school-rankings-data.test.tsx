// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { mount, renderHook, flush } from "../helpers/mount";
import { SCHOOL_DATASETS } from "../../src/leaderboard/leaderboardUtils";

const m = vi.hoisted(() => ({ loadRankingDataset: vi.fn() }));
vi.mock("../../src/index", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/index")>()),
  loadRankingDataset: m.loadRankingDataset,
}));

const { useSchoolRankingsData } = await import("../../src/leaderboard/hooks/useSchoolRankingsData");

const dataset = (id: string) => ({ id, entries: [] }) as never;

beforeEach(() => {
  m.loadRankingDataset.mockReset();
});

describe("useSchoolRankingsData", () => {
  it("does nothing while disabled, but reports loading as false", async () => {
    const hook = await renderHook(() => useSchoolRankingsData(false));
    expect(m.loadRankingDataset).not.toHaveBeenCalled();
    expect(hook.result.current).toEqual({ datasets: {}, loading: false, error: null });
    await hook.unmount();
  });

  it("loads every division for the current season in parallel", async () => {
    m.loadRankingDataset.mockImplementation(async (id: string) => dataset(id));
    const hook = await renderHook(() => useSchoolRankingsData(true));
    await flush();
    expect(m.loadRankingDataset).toHaveBeenCalledTimes(SCHOOL_DATASETS.length);
    expect(m.loadRankingDataset.mock.calls.every((call) => call.length === 1)).toBe(true);
    expect(Object.keys(hook.result.current.datasets).sort()).toEqual(SCHOOL_DATASETS.map((d) => d.division).sort());
    expect(hook.result.current.loading).toBe(false);
    expect(hook.result.current.error).toBeNull();
    await hook.unmount();
  });

  it("passes a past season through and does not reload on re-render", async () => {
    m.loadRankingDataset.mockImplementation(async (id: string) => dataset(id));
    function Harness({ tick }: { tick: number }) {
      const { datasets } = useSchoolRankingsData(true, 2024);
      return <span>{`${tick}:${Object.keys(datasets).length}`}</span>;
    }
    const view = await mount(<Harness tick={1} />);
    await flush();
    expect(m.loadRankingDataset.mock.calls.every((call) => call[1] === 2024)).toBe(true);
    const calls = m.loadRankingDataset.mock.calls.length;
    await view.rerender(<Harness tick={2} />);
    expect(view.container.textContent).toBe(`2:${SCHOOL_DATASETS.length}`);
    expect(m.loadRankingDataset.mock.calls.length).toBe(calls);
    await view.unmount();
  });

  it("leaves out divisions that fail but reports no error while some load", async () => {
    m.loadRankingDataset.mockImplementation(async (id: string) => {
      if (id === SCHOOL_DATASETS[0].datasetId) throw new Error("bad csv");
      return dataset(id);
    });
    const hook = await renderHook(() => useSchoolRankingsData(true));
    await flush();
    expect(hook.result.current.datasets[SCHOOL_DATASETS[0].division]).toBeUndefined();
    expect(hook.result.current.datasets[SCHOOL_DATASETS[1].division]).toBeDefined();
    expect(hook.result.current.error).toBeNull();
    await hook.unmount();
  });

  it("reports the first failure when nothing loads", async () => {
    m.loadRankingDataset.mockImplementation(async () => {
      throw new Error("offline");
    });
    const hook = await renderHook(() => useSchoolRankingsData(true));
    await flush();
    expect(hook.result.current.error).toBe("offline");
    expect(hook.result.current.datasets).toEqual({});
    await hook.unmount();
  });

  it("uses a generic message for non-Error rejections", async () => {
    m.loadRankingDataset.mockImplementation(async () => Promise.reject("nope"));
    const hook = await renderHook(() => useSchoolRankingsData(true));
    await flush();
    expect(hook.result.current.error).toBe("Failed to load rankings");
    await hook.unmount();
  });
});
