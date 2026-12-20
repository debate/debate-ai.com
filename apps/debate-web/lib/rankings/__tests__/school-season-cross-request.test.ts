/**
 * A school-seasons visit that ends while CREATE TABLE is still in flight used
 * to leave a module-level Promise behind. Workers then refuse to settle that
 * Promise for the next request, and `/api/rankings/school-seasons` answers 502.
 */
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { describe, expect, it, vi } from "vite-plus/test";
import * as schema from "../../database/schema";
import { getSchoolSeasons } from "../school-season-store";

const CROSS_REQUEST =
  "This promise was created by a request that has since ended, so it can never settle.";

describe("school season store across requests", () => {
  it("creates tables on the next visit after the first CREATE TABLE never settles", async () => {
    const inner = drizzle(createClient({ url: ":memory:" }), { schema }) as unknown as Parameters<
      typeof getSchoolSeasons
    >[0];
    let hangFirstCreate = true;
    let rejectFirst: ((error: Error) => void) | undefined;
    const firstCreate = new Promise<never>((_, reject) => {
      rejectFirst = reject;
    });
    const db = {
      run: (query: Parameters<typeof inner.run>[0]) => {
        if (hangFirstCreate) {
          hangFirstCreate = false;
          return firstCreate;
        }
        return inner.run(query);
      },
      all: (query: Parameters<typeof inner.all>[0]) => inner.all(query),
    } as typeof inner;

    const fetchFile = vi.fn(async () => ({ status: 404, body: "" }));
    const options = {
      now: new Date("2017-09-01T00:00:00Z"),
      budget: 0,
      fetchFile,
    };
    const first = getSchoolSeasons(db, "zed-test", options);
    await vi.waitFor(() => {
      expect(hangFirstCreate).toBe(false);
    });
    const second = getSchoolSeasons(db, "zed-test", options);

    rejectFirst?.(new Error(CROSS_REQUEST));
    await expect(first).rejects.toThrow(CROSS_REQUEST);
    await expect(second).resolves.toMatchObject({ seasons: [] });
  });
});
