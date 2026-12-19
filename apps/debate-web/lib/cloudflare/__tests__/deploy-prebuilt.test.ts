/**
 * Pins the post-vinext deploy path: Vite plugin v2 Build Output must go through
 * `cf deploy --prebuilt`, not bare `wrangler deploy` (wrangler 4.17x refuses
 * when `.cloudflare/output` exists). Also covers optional Worker rename for
 * GitHub Actions (`debate-ai-com` via deploy.json).
 */
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { afterEach, describe, expect, it } from "vite-plus/test";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const moduleUrl = pathToFileURL(path.join(scriptDir, "../deploy-prebuilt.mjs")).href;

const { buildCfDeployArgv, renameBuildOutputWorker } = await import(moduleUrl);

describe("buildCfDeployArgv", () => {
  it("always asks cf to deploy existing Build Output", () => {
    const prev = process.env.CI;
    delete process.env.CI;
    delete process.env.WORKERS_CI;
    delete process.env.CF_PAGES;
    try {
      expect(buildCfDeployArgv()).toEqual(["deploy", "--prebuilt"]);
      expect(buildCfDeployArgv({ dryRun: true })).toEqual([
        "deploy",
        "--prebuilt",
        "--dry-run",
      ]);
      expect(buildCfDeployArgv({ force: true })).toEqual(["deploy", "--prebuilt", "--force"]);
    } finally {
      if (prev === undefined) delete process.env.CI;
      else process.env.CI = prev;
    }
  });

  it("passes --force when CI is set so Workers Builds is non-interactive", () => {
    const prev = process.env.CI;
    process.env.CI = "true";
    try {
      expect(buildCfDeployArgv()).toEqual(["deploy", "--prebuilt", "--force"]);
    } finally {
      if (prev === undefined) delete process.env.CI;
      else process.env.CI = prev;
    }
  });
});

describe("renameBuildOutputWorker", () => {
  let root: string;

  afterEach(() => {
    if (root) rmSync(root, { recursive: true, force: true });
  });

  function writeWorkerConfig(config: Record<string, unknown>) {
    root = mkdtempSync(path.join(tmpdir(), "deploy-prebuilt-"));
    const dir = path.join(root, ".cloudflare/output/v1/workers/default");
    mkdirSync(dir, { recursive: true });
    const configPath = path.join(dir, "worker.config.json");
    writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`);
    return configPath;
  }

  it("rewrites name and same-script durable-object worker refs", () => {
    const configPath = writeWorkerConfig({
      name: "d-ebate-app",
      env: {
        DEBATE_ROOMS: {
          type: "durable-object",
          worker: "d-ebate-app",
          exportName: "DebateRoomSignal",
        },
        debate_db: { type: "d1", name: "debate-ai-db", id: "x" },
      },
    });

    const result = renameBuildOutputWorker(root, "debate-ai-com");
    expect(result).toMatchObject({ previous: "d-ebate-app", renamed: true });

    const updated = JSON.parse(readFileSync(configPath, "utf8"));
    expect(updated.name).toBe("debate-ai-com");
    expect(updated.env.DEBATE_ROOMS.worker).toBe("debate-ai-com");
    expect(updated.env.debate_db).toEqual({ type: "d1", name: "debate-ai-db", id: "x" });
  });

  it("is a no-op when the name already matches", () => {
    writeWorkerConfig({ name: "debate-ai-com", env: {} });
    expect(renameBuildOutputWorker(root, "debate-ai-com")).toMatchObject({
      previous: "debate-ai-com",
      renamed: false,
    });
  });
});
