import { afterEach, describe, expect, it, vi } from "vitest";

import {
  firstBundledUrl,
  isBundled,
  probeBundledExists,
  probeRemoteReachable,
  resolveLaunchUrl,
} from "../dist/splash-resolve.js";

const sources = [
  { id: "live", label: "debate-ai.com", url: "https://debate-ai.com" },
  { id: "beta", label: "Beta", url: "https://d.ebate.app" },
  { id: "offline", label: "Offline", url: "offline/index.html" },
];

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("isBundled / firstBundledUrl", () => {
  it("treats scheme-less paths as bundled and finds the offline source", () => {
    expect(isBundled("offline/index.html")).toBe(true);
    expect(isBundled("https://debate-ai.com")).toBe(false);
    expect(firstBundledUrl(sources)).toBe("offline/index.html");
    expect(firstBundledUrl([{ id: "live", url: "https://debate-ai.com" }])).toBeNull();
  });
});

describe("probeBundledExists", () => {
  it("is true only for an ok HEAD response", async () => {
    const ok = vi.fn(async () => ({ ok: true }));
    const missing = vi.fn(async () => ({ ok: false }));
    const boom = vi.fn(async () => {
      throw new Error("offline");
    });
    await expect(probeBundledExists("offline/index.html", { fetchImpl: ok as unknown as typeof fetch })).resolves.toBe(
      true,
    );
    await expect(
      probeBundledExists("offline/index.html", { fetchImpl: missing as unknown as typeof fetch }),
    ).resolves.toBe(false);
    await expect(
      probeBundledExists("offline/index.html", { fetchImpl: boom as unknown as typeof fetch }),
    ).resolves.toBe(false);
  });
});

describe("probeRemoteReachable", () => {
  it("treats a resolved no-cors fetch as reachable", async () => {
    const fetchImpl = vi.fn(async () => new Response(null));
    await expect(
      probeRemoteReachable("https://debate-ai.com", { fetchImpl: fetchImpl as unknown as typeof fetch }),
    ).resolves.toBe(true);
    expect(fetchImpl).toHaveBeenCalledWith(
      "https://debate-ai.com",
      expect.objectContaining({ method: "GET", mode: "no-cors" }),
    );
  });

  it("is false when fetch fails or times out", async () => {
    const boom = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    });
    await expect(
      probeRemoteReachable("https://debate-ai.com", { fetchImpl: boom as unknown as typeof fetch }),
    ).resolves.toBe(false);

    vi.useFakeTimers();
    const hanging = vi.fn((_url: string, init?: RequestInit) => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
      });
    });
    const pending = probeRemoteReachable("https://debate-ai.com", {
      fetchImpl: hanging as unknown as typeof fetch,
      timeoutMs: 100,
    });
    await vi.advanceTimersByTimeAsync(100);
    await expect(pending).resolves.toBe(false);
  });
});

describe("resolveLaunchUrl", () => {
  const probeBundled = vi.fn(async (url: string) => url === "offline/index.html");
  const probeRemote = vi.fn(async () => true);

  afterEach(() => {
    probeBundled.mockClear();
    probeRemote.mockClear();
    probeBundled.mockImplementation(async (url: string) => url === "offline/index.html");
    probeRemote.mockImplementation(async () => true);
  });

  it("keeps a present bundled source as-is", async () => {
    await expect(
      resolveLaunchUrl({
        chosenUrl: "offline/index.html",
        sources,
        fallbackUrl: "https://debate-ai.com",
        online: false,
        probeBundledExists: probeBundled,
        probeRemoteReachable: probeRemote,
      }),
    ).resolves.toBe("offline/index.html");
    expect(probeRemote).not.toHaveBeenCalled();
  });

  it("falls back from a missing bundled page to the profile site", async () => {
    probeBundled.mockResolvedValue(false);
    await expect(
      resolveLaunchUrl({
        chosenUrl: "offline/index.html",
        sources,
        fallbackUrl: "https://debate-ai.com",
        online: true,
        probeBundledExists: probeBundled,
        probeRemoteReachable: probeRemote,
      }),
    ).resolves.toBe("https://debate-ai.com");
  });

  it("opens the remote source when the network is up", async () => {
    await expect(
      resolveLaunchUrl({
        chosenUrl: "https://debate-ai.com",
        sources,
        fallbackUrl: "https://debate-ai.com",
        online: true,
        probeBundledExists: probeBundled,
        probeRemoteReachable: probeRemote,
      }),
    ).resolves.toBe("https://debate-ai.com");
    expect(probeRemote).toHaveBeenCalledWith("https://debate-ai.com");
  });

  it("loads the offline dashboard when navigator reports offline", async () => {
    await expect(
      resolveLaunchUrl({
        chosenUrl: "https://debate-ai.com",
        sources,
        fallbackUrl: "https://debate-ai.com",
        online: false,
        probeBundledExists: probeBundled,
        probeRemoteReachable: probeRemote,
      }),
    ).resolves.toBe("offline/index.html");
    expect(probeRemote).not.toHaveBeenCalled();
  });

  it("loads the offline dashboard when the remote probe fails", async () => {
    probeRemote.mockResolvedValue(false);
    await expect(
      resolveLaunchUrl({
        chosenUrl: "https://d.ebate.app",
        sources,
        fallbackUrl: "https://debate-ai.com",
        online: true,
        probeBundledExists: probeBundled,
        probeRemoteReachable: probeRemote,
      }),
    ).resolves.toBe("offline/index.html");
  });

  it("keeps the remote URL when offline but no bundled build exists", async () => {
    probeBundled.mockResolvedValue(false);
    probeRemote.mockResolvedValue(false);
    await expect(
      resolveLaunchUrl({
        chosenUrl: "https://debate-ai.com",
        sources: [{ id: "live", url: "https://debate-ai.com" }],
        fallbackUrl: "https://debate-ai.com",
        online: false,
        probeBundledExists: probeBundled,
        probeRemoteReachable: probeRemote,
      }),
    ).resolves.toBe("https://debate-ai.com");
  });
});
