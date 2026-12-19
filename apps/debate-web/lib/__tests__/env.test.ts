import { afterEach, describe, expect, it, vi } from "vite-plus/test";

const { getCloudflareContext } = vi.hoisted(() => ({
  getCloudflareContext: vi.fn(() => undefined as { env?: Record<string, unknown> } | undefined),
}));

vi.mock("@/lib/database/context", () => ({ getCloudflareContext, getDBFromContext: async () => { throw new Error("getDBFromContext unused in this test"); },
  getCorpusDBFromContext: async () => { throw new Error("getCorpusDBFromContext unused in this test"); }, }));

const { getEnv } = await import("../env");

afterEach(() => {
  getCloudflareContext.mockReset();
  getCloudflareContext.mockReturnValue(undefined);
  delete process.env.ENV_TEST_KEY;
});

describe("getEnv", () => {
  it("returns a non-empty Worker string binding", () => {
    getCloudflareContext.mockReturnValue({ env: { ENV_TEST_KEY: "from-worker" } });
    expect(getEnv("ENV_TEST_KEY")).toBe("from-worker");
  });

  it("ignores non-string Worker bindings (D1, R2, …)", () => {
    getCloudflareContext.mockReturnValue({
      env: { debate_db: { prepare: () => undefined }, ENV_TEST_KEY: {} },
    });
    process.env.ENV_TEST_KEY = "from-process";
    expect(getEnv("ENV_TEST_KEY")).toBe("from-process");
    expect(getEnv("debate_db")).toBeUndefined();
  });

  it("falls back to process.env when the Worker value is empty", () => {
    getCloudflareContext.mockReturnValue({ env: { ENV_TEST_KEY: "" } });
    process.env.ENV_TEST_KEY = "from-process";
    expect(getEnv("ENV_TEST_KEY")).toBe("from-process");
  });
});
