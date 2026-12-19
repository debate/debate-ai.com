import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vite-plus/test";
import {
  collectPinnedSpecs,
  detectIndent,
  readUpdatePins,
  restorePinnedSpecs,
} from "../../../../.github/scripts/dependency-pins";

const repoRoot = path.resolve(import.meta.dirname, "../../../..");

const manifest = {
  name: "pkg",
  dependencies: { "grab-url": "^3.0.11" },
  devDependencies: {
    "@hey-api/openapi-ts": "0.0.0-next-20260930190945",
    api2ai: "1.0.6",
    vitest: "^5.1.2",
  },
  updatePins: {
    "@hey-api/openapi-ts": "TypeScript 7",
    api2ai: "no dist/",
  },
};

describe("readUpdatePins", () => {
  it("returns no pins when the field is absent", () => {
    expect(readUpdatePins({ name: "x" }).size).toBe(0);
  });

  it("reads each pin with its reason", () => {
    expect([...readUpdatePins(manifest)]).toEqual([
      ["@hey-api/openapi-ts", "TypeScript 7"],
      ["api2ai", "no dist/"],
    ]);
  });

  it.each([[["api2ai"]], ["api2ai"], [null]])(
    "rejects a non-object field (%j)",
    (updatePins) => {
      expect(() => readUpdatePins({ updatePins })).toThrow(/must be an object/);
    },
  );

  it.each([[""], ["  "], [true]])("rejects a pin with no reason (%j)", (reason) => {
    expect(() => readUpdatePins({ updatePins: { api2ai: reason } })).toThrow(
      /updatePins\.api2ai/,
    );
  });
});

describe("collectPinnedSpecs", () => {
  it("snapshots the current spec and section of each pin", () => {
    expect(collectPinnedSpecs(manifest)).toEqual({
      specs: [
        {
          name: "@hey-api/openapi-ts",
          section: "devDependencies",
          spec: "0.0.0-next-20260930190945",
        },
        { name: "api2ai", section: "devDependencies", spec: "1.0.6" },
      ],
      missing: [],
    });
  });

  it("records a dependency declared in more than one section once per section", () => {
    const { specs } = collectPinnedSpecs({
      dependencies: { react: "19.0.0" },
      peerDependencies: { react: ">=19" },
      updatePins: { react: "why" },
    });
    expect(specs.map((s) => [s.section, s.spec])).toEqual([
      ["dependencies", "19.0.0"],
      ["peerDependencies", ">=19"],
    ]);
  });

  it("reports a pin the package does not depend on", () => {
    expect(
      collectPinnedSpecs({ devDependencies: {}, updatePins: { gone: "why" } }),
    ).toEqual({ specs: [], missing: ["gone"] });
  });
});

describe("restorePinnedSpecs", () => {
  const original = `${JSON.stringify(manifest, null, 2)}\n`;
  const { specs } = collectPinnedSpecs(manifest);

  it("puts back pins `bun update --latest` moved and keeps other updates", () => {
    const updated = JSON.parse(original) as typeof manifest;
    updated.devDependencies["@hey-api/openapi-ts"] = "^0.99.0";
    updated.devDependencies.api2ai = "^1.0.79";
    updated.devDependencies.vitest = "^5.2.0";

    const { text, restored } = restorePinnedSpecs(
      `${JSON.stringify(updated, null, 2)}\n`,
      specs,
    );

    const result = JSON.parse(text) as typeof manifest;
    expect(result.devDependencies).toEqual({
      "@hey-api/openapi-ts": "0.0.0-next-20260930190945",
      api2ai: "1.0.6",
      vitest: "^5.2.0",
    });
    expect(restored.map((p) => [p.name, p.updatedTo])).toEqual([
      ["@hey-api/openapi-ts", "^0.99.0"],
      ["api2ai", "^1.0.79"],
    ]);
    expect(text.endsWith("}\n")).toBe(true);
  });

  it("leaves the text byte-for-byte alone when no pin moved", () => {
    const tabbed = JSON.stringify(manifest, null, "\t");
    expect(restorePinnedSpecs(tabbed, specs)).toEqual({ text: tabbed, restored: [] });
  });

  it("re-adds a pin the update removed, keeping the file's indentation", () => {
    const updated = JSON.parse(original) as Record<string, Record<string, string>>;
    delete updated.devDependencies.api2ai;

    const { text, restored } = restorePinnedSpecs(
      JSON.stringify(updated, null, 4),
      specs,
    );

    expect(JSON.parse(text).devDependencies.api2ai).toBe("1.0.6");
    expect(restored).toEqual([
      { name: "api2ai", section: "devDependencies", spec: "1.0.6", updatedTo: undefined },
    ]);
    expect(text).toMatch(/^\{\n {4}"name"/);
    expect(text.endsWith("\n")).toBe(false);
  });
});

describe("detectIndent", () => {
  it.each([
    ['{\n  "a": 1\n}', "  "],
    ['{\n\t"a": 1\n}', "\t"],
    ['{"a":1}', 2],
  ])("detects the indent of %j", (text, indent) => {
    expect(detectIndent(text)).toBe(indent);
  });
});

describe("repository pins", () => {
  it("debate-api-client pins the openapi-ts build and api2ai release it depends on", () => {
    const pkg = JSON.parse(
      readFileSync(
        path.join(repoRoot, "packages/platform/debate-api-client/package.json"),
        "utf8",
      ),
    ) as Record<string, unknown>;

    const { specs, missing } = collectPinnedSpecs(pkg);
    expect(missing).toEqual([]);
    expect(Object.fromEntries(specs.map((s) => [s.name, s.spec]))).toEqual({
      "@hey-api/openapi-ts": expect.stringMatching(/^0\.0\.0-next-/),
      api2ai: "1.0.6",
    });
  });
});
