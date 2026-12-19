import { describe, expect, it } from "vite-plus/test";
import {
  gzip,
  gunzip,
  gzipAsync,
  isGzip,
  __resetGzipWorkerStateForTests,
  GZIP_WORKER_TIMEOUT_MS,
} from "../src/native/codec";

describe("native gzip codec", () => {
  it("round-trips bytes and sniffs magic", async () => {
    __resetGzipWorkerStateForTests();
    const raw = new TextEncoder().encode(JSON.stringify({ a: 1, pad: "x".repeat(200) }));
    expect(isGzip(raw)).toBe(false);
    const zipped = gzip(raw);
    expect(isGzip(zipped)).toBe(true);
    expect(new TextDecoder().decode(gunzip(zipped))).toBe(new TextDecoder().decode(raw));
    const asyncZipped = await gzipAsync(raw, GZIP_WORKER_TIMEOUT_MS);
    expect(isGzip(asyncZipped)).toBe(true);
    expect(gunzip(asyncZipped)).toEqual(gunzip(zipped));
  });
});
