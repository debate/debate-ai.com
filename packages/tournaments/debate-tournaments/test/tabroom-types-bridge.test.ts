/**
 * Coverage for the @debate-ai/tournaments/types bridge over @debate-ai/tabroom.
 */
import { describe, expect, it } from "vite-plus/test";
import { id } from "@debate-ai/tabroom/types/src/utils.js";
import { parseTabroom, tabroomSchemas } from "../src/types";

describe("parseTabroom / tabroomSchemas bridge", () => {
  it("exposes upstream schemas and parses without throwing on failure", () => {
    expect(Object.keys(tabroomSchemas).length).toBeGreaterThan(10);
    const parsed = parseTabroom(id, "3");
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.data).toBe(3);
    const bad = parseTabroom(id, "nope");
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.issues.length).toBeGreaterThan(0);
  });
});
