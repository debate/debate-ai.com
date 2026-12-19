/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { cleanup, flush, mount } from "../helpers/dom";

const KEY = "debate-ai:personal-username";
let fetchMock: ReturnType<typeof vi.fn>;
let usePersonalUsername: typeof import("../../src/docs/use-personal-username").usePersonalUsername;

function Probe() {
  return <span data-name>{String(usePersonalUsername())}</span>;
}
const shown = () => document.querySelector("[data-name]")!.textContent;

const answer = (body: unknown, ok = true) => ({ ok, json: async () => body }) as unknown as Response;

beforeEach(async () => {
  vi.resetModules();
  localStorage.clear();
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  ({ usePersonalUsername } = await import("../../src/docs/use-personal-username"));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("usePersonalUsername", () => {
  it("is null while the handle is being fetched, then shows and remembers it", async () => {
    fetchMock.mockResolvedValue(answer({ handle: "alexgul" }));
    mount(<Probe />);
    expect(shown()).toBe("null");
    await flush();
    expect(shown()).toBe("alexgul");
    expect(localStorage.getItem(KEY)).toBe("alexgul");
    expect(fetchMock).toHaveBeenCalledWith("/api/users/handle", { credentials: "same-origin" });
  });

  it("shows the remembered handle straight away on a reload", async () => {
    localStorage.setItem(KEY, "alexgul");
    fetchMock.mockReturnValue(new Promise(() => {}));
    mount(<Probe />);
    await flush(1);
    expect(shown()).toBe("alexgul");
  });

  it("asks the server only once per page load, however many components mount", async () => {
    fetchMock.mockResolvedValue(answer({ handle: "alexgul" }));
    mount(
      <>
        <Probe />
        <Probe />
      </>,
    );
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("forgets the handle when the server answers with no usable one", async () => {
    localStorage.setItem(KEY, "alexgul");
    fetchMock.mockResolvedValue(answer({ handle: "not a valid handle!" }));
    mount(<Probe />);
    await flush();
    expect(shown()).toBe("null");
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it("treats a signed-out answer (non-ok) as no username", async () => {
    fetchMock.mockResolvedValue(answer({}, false));
    mount(<Probe />);
    await flush();
    expect(shown()).toBe("null");
  });

  it("keeps the remembered handle when offline, and retries on the next mount", async () => {
    localStorage.setItem(KEY, "alexgul");
    fetchMock.mockRejectedValueOnce(new Error("offline"));
    const first = mount(<Probe />);
    await flush();
    expect(shown()).toBe("alexgul");
    first.unmount();
    fetchMock.mockResolvedValue(answer({ handle: "alexgul2" }));
    mount(<Probe />);
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(shown()).toBe("alexgul2");
  });

  it("still works when storage is blocked", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    fetchMock.mockResolvedValue(answer({ handle: "alexgul" }));
    mount(<Probe />);
    await flush();
    expect(shown()).toBe("alexgul");
  });
});
