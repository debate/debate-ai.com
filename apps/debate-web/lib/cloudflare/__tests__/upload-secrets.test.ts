/**
 * Pins the secrets bulk-upload helper: staging (`d-ebate-app`) and prod
 * (`debate-ai-com`), names-only logging, and a dry-run path that never
 * shells out to Wrangler.
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { afterEach, describe, expect, it } from "vite-plus/test";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const scriptPath = path.join(scriptDir, "../upload-secrets.mjs");
const moduleUrl = pathToFileURL(scriptPath).href;

const {
	PROD_WORKER,
	STAGING_WORKER,
	TARGET_WORKERS,
	SECRET_BULK_LIMIT,
	buildSecretBulkArgv,
	formatPlan,
	helpText,
	loadSecretNames,
	parseArgs,
	parseDevVarsNames,
	parseSecretNames,
	resolveDevVarsPath,
	resolveWorkerName,
	resolveWorkers,
} = await import(moduleUrl);

const temps: string[] = [];

afterEach(() => {
	while (temps.length > 0) {
		const dir = temps.pop();
		if (dir) rmSync(dir, { recursive: true, force: true });
	}
});

function tempDir() {
	const dir = mkdtempSync(path.join(tmpdir(), "upload-secrets-"));
	temps.push(dir);
	return dir;
}

describe("TARGET_WORKERS", () => {
	it("targets prod debate-ai-com and staging d-ebate-app", () => {
		expect(PROD_WORKER).toBe("debate-ai-com");
		expect(STAGING_WORKER).toBe("d-ebate-app");
		expect(TARGET_WORKERS).toEqual(["debate-ai-com", "d-ebate-app"]);
	});
});

describe("parseArgs / resolveWorkers", () => {
	it("defaults to both Workers and a dry-run flag", () => {
		expect(parseArgs([])).toEqual({ names: [], file: undefined, dryRun: false, help: false });
		expect(resolveWorkers([])).toEqual(["debate-ai-com", "d-ebate-app"]);
		expect(parseArgs(["--dry-run", "--name", "d-ebate-app"]).dryRun).toBe(true);
		expect(resolveWorkers(["d-ebate-app"])).toEqual(["d-ebate-app"]);
	});

	it("maps prod and staging aliases to the Worker script names", () => {
		expect(resolveWorkerName("prod")).toBe("debate-ai-com");
		expect(resolveWorkerName("production")).toBe("debate-ai-com");
		expect(resolveWorkerName("staging")).toBe("d-ebate-app");
		expect(resolveWorkers(["staging", "prod"])).toEqual(["d-ebate-app", "debate-ai-com"]);
	});

	it("accepts repeated --name and --file=", () => {
		expect(parseArgs(["--name=debate-ai-com", "--name", "d-ebate-app", "--file=./.dev.vars"])).toEqual({
			names: ["debate-ai-com", "d-ebate-app"],
			file: "./.dev.vars",
			dryRun: false,
			help: false,
		});
		expect(resolveWorkers(["debate-ai-com", "debate-ai-com"])).toEqual(["debate-ai-com"]);
	});

	it("rejects unknown flags and a missing --name value", () => {
		expect(() => parseArgs(["--upload"])).toThrow(/Unknown argument/);
		expect(() => parseArgs(["--name"])).toThrow(/--name requires/);
	});
});

describe("parseSecretNames", () => {
	it("reads dotenv names and drops values, comments, and export prefixes", () => {
		const names = parseDevVarsNames(
			[
				"# comment",
				"BETTER_AUTH_SECRET=super-secret-value",
				'OPENROUTER_API_KEY="quoted-secret"',
				"export ADMIN_EMAILS=ops@example.com",
				"",
				"BETTER_AUTH_SECRET=rotated",
			].join("\n"),
		);
		expect(names).toEqual(["BETTER_AUTH_SECRET", "OPENROUTER_API_KEY", "ADMIN_EMAILS"]);
		expect(names.join("\n")).not.toContain("super-secret-value");
		expect(names.join("\n")).not.toContain("quoted-secret");
	});

	it("reads JSON object keys and ignores values, including null deletions", () => {
		const names = parseSecretNames('{"KEEP":"json-secret","DROP":null}');
		expect(names).toEqual(["KEEP", "DROP"]);
		expect(JSON.stringify(names)).not.toContain("json-secret");
	});

	it("fails on a bad line without echoing that line", () => {
		expect(() => parseDevVarsNames("not-an-assignment")).toThrow(/Invalid assignment on line 1/);
		try {
			parseDevVarsNames("not-an-assignment-with-secret-value");
		} catch (error) {
			expect(String(error)).not.toContain("secret-value");
		}
	});
});

describe("loadSecretNames / resolveDevVarsPath", () => {
	it("loads names from a fixture file and refuses a missing path", () => {
		const dir = tempDir();
		const file = path.join(dir, ".dev.vars");
		writeFileSync(file, "FOO=do-not-print\nBAR=also-hidden\n");
		expect(loadSecretNames(file)).toEqual(["FOO", "BAR"]);
		expect(resolveDevVarsPath({ file, cwd: dir })).toBe(file);
		expect(() => resolveDevVarsPath({ file: path.join(dir, "missing.dev.vars"), cwd: dir })).toThrow(
			/not found/,
		);
	});

	it("rejects an empty file and more than the bulk limit", () => {
		const dir = tempDir();
		const empty = path.join(dir, "empty.dev.vars");
		writeFileSync(empty, "# only comments\n");
		expect(() => loadSecretNames(empty)).toThrow(/no secret names/);

		const many = path.join(dir, "many.dev.vars");
		const lines = Array.from({ length: SECRET_BULK_LIMIT + 1 }, (_, i) => `KEY_${i}=v${i}`);
		writeFileSync(many, `${lines.join("\n")}\n`);
		expect(() => loadSecretNames(many)).toThrow(/at most 100 secrets/);
	});
});

describe("buildSecretBulkArgv / formatPlan / helpText", () => {
	it("matches wrangler secret bulk --name for each Worker", () => {
		expect(buildSecretBulkArgv("/tmp/.dev.vars", "debate-ai-com")).toEqual([
			"secret",
			"bulk",
			"/tmp/.dev.vars",
			"--name",
			"debate-ai-com",
		]);
		expect(buildSecretBulkArgv("/tmp/.dev.vars", "d-ebate-app")).toContain("d-ebate-app");
	});

	it("plans with names and Workers and never interpolates values", () => {
		const plan = formatPlan({
			file: "/tmp/.dev.vars",
			workers: [...TARGET_WORKERS],
			names: ["FOO", "BAR"],
			dryRun: true,
		});
		expect(plan).toContain("dry-run (no upload)");
		expect(plan).toContain("debate-ai-com, d-ebate-app");
		expect(plan).toContain("FOO, BAR");
		expect(plan).not.toMatch(/=/);
	});

	it("documents both Worker names in --help", () => {
		const help = helpText();
		expect(help).toContain("debate-ai-com");
		expect(help).toContain("d-ebate-app");
		expect(help).toContain("npx wrangler secret bulk .dev.vars --name debate-ai-com");
		expect(help).toContain("Never prints secret values");
		expect(help).toContain("staging, d-ebate-app");
		expect(help).toContain("prod, production, debate-ai-com");
	});
});

describe("CLI", () => {
	it("prints help and a dry-run plan without secret values", () => {
		const help = spawnSync(process.execPath, [scriptPath, "--help"], { encoding: "utf8" });
		expect(help.status).toBe(0);
		expect(help.stdout).toContain("debate-ai-com");
		expect(help.stdout).toContain("d-ebate-app");

		const dir = tempDir();
		const file = path.join(dir, ".dev.vars");
		writeFileSync(file, "FOO=cli-secret-value\nBAR=another-secret\n");
		const dry = spawnSync(
			process.execPath,
			[scriptPath, "--dry-run", "--file", file],
			{ encoding: "utf8" },
		);
		expect(dry.status).toBe(0);
		expect(dry.stdout).toContain("dry-run (no upload)");
		expect(dry.stdout).toContain("FOO, BAR");
		expect(dry.stdout).toContain("debate-ai-com, d-ebate-app");
		expect(dry.stdout).not.toContain("cli-secret-value");
		expect(dry.stdout).not.toContain("another-secret");
		expect(dry.stderr).toBe("");
	});
});
