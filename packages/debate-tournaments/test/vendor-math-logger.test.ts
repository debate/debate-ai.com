/**
 * Vendored Tabroom math helper + Workers logger overlay.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { addDecimals } from "../vendor/tabroom-build/indexcards/api/helpers/math.js";
import logger, { logDB, setupRequest } from "../vendor/tabroom-build/indexcards/api/helpers/logger.js";

describe("addDecimals", () => {
  it("sums floating speaker points without IEEE drift", () => {
    expect(addDecimals([28.5, 0.1])).toBe(28.6);
    expect(addDecimals([0, 0.05, 0.05])).toBe(0.1);
    expect(addDecimals([])).toBe(0);
  });
});

describe("logger overlay", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("writes warn/error at the default level and exposes progress helpers", () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const log = vi.spyOn(console, "log").mockImplementation(() => {});

    // Default tabroomConfig.logging.level is "warn", so info/debug are quiet.
    logger.info("hello");
    logger.debug("dbg");
    logger.http("http");
    logger.verbose("v");
    logger.silly("s");
    logger.warn("w");
    logger.error("boom");
    logger.progress("p");
    logger.progressEnd("pe");
    logger.log("warn", "via-log");
    expect(logger.child()).toBe(logger);
    logDB();
    expect(setupRequest({} as never, {} as never, () => "next")).toBe("next");

    expect(info).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalled();
    expect(error).toHaveBeenCalled();
    expect(log).toHaveBeenCalled();
  });
});
