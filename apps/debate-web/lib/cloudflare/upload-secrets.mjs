#!/usr/bin/env node
/**
 * Upload a local vars file to both Cloudflare Workers with `wrangler secret bulk`.
 *
 * Staging is `d-ebate-app` (Workers Builds / `cloudflare.config.ts`). Production
 * is `debate-ai-com` (GitHub Actions / `deploy.json` `productionWorkerName`).
 * A bulk upload without `--name` would follow `wrangler.jsonc` (`debate-ai-com`)
 * and leave staging unchanged, so this helper always passes `--name` and
 * defaults to both.
 *
 * Dry-run and `--help` never call Wrangler. Secret values stay in the file:
 * this script logs names only, never values, and never writes a copy.
 *
 * Usage (repo root or apps/debate-web):
 *   bun run secrets:upload -- --help
 *   bun run secrets:upload -- --dry-run
 *   bun run secrets:upload
 *   bun run secrets:upload -- --name prod
 *   bun run secrets:upload -- --name staging
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const repoRoot = path.resolve(appRoot, "../..");
const require = createRequire(path.join(appRoot, "package.json"));

/** Cloudflare bulk secret API limit (`wrangler secret bulk`). */
export const SECRET_BULK_LIMIT = 100;

/** Production Worker (`debate-ai.com` / GitHub Actions). */
export const PROD_WORKER = "debate-ai-com";
/** Staging Worker (`d.ebate.app` / Workers Builds). */
export const STAGING_WORKER = "d-ebate-app";

/**
 * Both live Workers that must receive the same vars file.
 * Order is prod then staging so a partial failure still names which ran.
 */
export const TARGET_WORKERS = Object.freeze([PROD_WORKER, STAGING_WORKER]);

/** `--name` aliases accepted in addition to the raw Worker script names. */
export const WORKER_ALIASES = Object.freeze({
	prod: PROD_WORKER,
	production: PROD_WORKER,
	staging: STAGING_WORKER,
});

const SECRET_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

export function parseArgs(argv) {
	const out = { names: [], file: undefined, dryRun: false, help: false };
	for (let i = 0; i < argv.length; i++) {
		const arg = argv[i];
		if (arg === "--name") {
			const name = argv[++i];
			if (!name) throw new Error("--name requires a Worker name");
			out.names.push(name);
		} else if (arg.startsWith("--name=")) {
			const name = arg.slice("--name=".length);
			if (!name) throw new Error("--name requires a Worker name");
			out.names.push(name);
		} else if (arg === "--file") {
			const file = argv[++i];
			if (!file) throw new Error("--file requires a path");
			out.file = file;
		} else if (arg.startsWith("--file=")) {
			const file = arg.slice("--file=".length);
			if (!file) throw new Error("--file requires a path");
			out.file = file;
		} else if (arg === "--dry-run") {
			out.dryRun = true;
		} else if (arg === "--help" || arg === "-h") {
			out.help = true;
		} else {
			throw new Error(`Unknown argument: ${arg}`);
		}
	}
	return out;
}

export function resolveWorkerName(name) {
	if (typeof name !== "string" || name.length === 0) {
		throw new Error("--name requires a Worker name");
	}
	return WORKER_ALIASES[name] ?? name;
}

export function resolveWorkers(names) {
	if (!names || names.length === 0) return [...TARGET_WORKERS];
	const workers = [];
	const seen = new Set();
	for (const name of names) {
		const resolved = resolveWorkerName(name);
		if (seen.has(resolved)) continue;
		seen.add(resolved);
		workers.push(resolved);
	}
	return workers;
}

/**
 * Read secret names from a dotenv or JSON secrets file. Values are discarded
 * so callers cannot accidentally log them.
 */
export function parseSecretNames(text) {
	const trimmed = text.replace(/^\uFEFF/, "").trim();
	if (trimmed.startsWith("{")) return parseJsonSecretNames(trimmed);
	return parseDevVarsNames(text);
}

function parseJsonSecretNames(text) {
	let parsed;
	try {
		parsed = JSON.parse(text);
	} catch {
		throw new Error("Could not parse the secrets file as JSON.");
	}
	if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
		throw new Error("JSON secrets file must be an object of name → value.");
	}
	const names = [];
	for (const name of Object.keys(parsed)) {
		assertSecretName(name, "JSON secrets file");
		names.push(name);
	}
	return names;
}

export function parseDevVarsNames(text) {
	const names = [];
	const seen = new Set();
	const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
	for (let i = 0; i < lines.length; i++) {
		const raw = lines[i];
		const line = raw.trim();
		if (!line || line.startsWith("#")) continue;
		const withoutExport = line.startsWith("export ") ? line.slice("export ".length).trim() : line;
		const eq = withoutExport.indexOf("=");
		if (eq <= 0) {
			throw new Error(`Invalid assignment on line ${i + 1} of the secrets file.`);
		}
		const name = withoutExport.slice(0, eq).trim();
		assertSecretName(name, `line ${i + 1}`);
		if (seen.has(name)) continue;
		seen.add(name);
		names.push(name);
	}
	return names;
}

function assertSecretName(name, where) {
	if (!SECRET_NAME.test(name)) {
		throw new Error(`Invalid secret name on ${where}.`);
	}
}

export function defaultDevVarsCandidates(cwd = process.cwd()) {
	const candidates = [
		path.resolve(appRoot, ".dev.vars"),
		path.resolve(cwd, ".dev.vars"),
		path.resolve(repoRoot, ".dev.vars"),
	];
	return [...new Set(candidates)];
}

export function resolveDevVarsPath({ file, cwd = process.cwd() } = {}) {
	if (file) {
		const resolved = path.resolve(cwd, file);
		if (!fs.existsSync(resolved)) {
			throw new Error(`Secrets file not found: ${resolved}`);
		}
		return resolved;
	}
	for (const candidate of defaultDevVarsCandidates(cwd)) {
		if (fs.existsSync(candidate)) return candidate;
	}
	throw new Error(
		"No .dev.vars found. Create apps/debate-web/.dev.vars (gitignored) or pass --file. Values are never committed.",
	);
}

export function loadSecretNames(filePath) {
	const text = fs.readFileSync(filePath, "utf8");
	const names = parseSecretNames(text);
	if (names.length === 0) {
		throw new Error(`${filePath} has no secret names.`);
	}
	if (names.length > SECRET_BULK_LIMIT) {
		throw new Error(
			`wrangler secret bulk accepts at most ${SECRET_BULK_LIMIT} secrets; the file has ${names.length} names.`,
		);
	}
	return names;
}

export function buildSecretBulkArgv(file, workerName) {
	if (typeof file !== "string" || file.length === 0) {
		throw new Error("buildSecretBulkArgv requires a secrets file path");
	}
	if (typeof workerName !== "string" || workerName.length === 0) {
		throw new Error("buildSecretBulkArgv requires a Worker name");
	}
	return ["secret", "bulk", file, "--name", workerName];
}

export function formatPlan({ file, workers, names, dryRun }) {
	const lines = [
		dryRun ? "upload-secrets: dry-run (no upload)" : "upload-secrets: uploading",
		`upload-secrets: file ${file}`,
		`upload-secrets: workers ${workers.join(", ")}`,
		`upload-secrets: names ${names.join(", ")}`,
	];
	return lines.join("\n");
}

export function helpText() {
	return `Upload Cloudflare Worker vars from a local .dev.vars (or other dotenv/JSON) file.

Targets (override with --name; default is both Workers):
  prod, production, debate-ai-com   production Worker
  staging, d-ebate-app              staging Worker

Equivalent Wrangler commands:
  npx wrangler secret bulk .dev.vars --name debate-ai-com
  npx wrangler secret bulk .dev.vars --name d-ebate-app

Usage:
  bun run secrets:upload -- --help
  bun run secrets:upload -- --dry-run
  bun run secrets:upload
  bun run secrets:upload -- --name staging
  bun run secrets:upload -- --name prod
  bun run secrets:upload -- --file apps/debate-web/.dev.vars

Options:
  --dry-run           Print file path, Worker names, and secret names; do not upload
  --name <worker>     Upload to this Worker only (repeatable; prod/staging aliases OK)
  --file <path>       Vars file (default: apps/debate-web/.dev.vars, then ./.dev.vars)
  -h, --help          Show this help

Reads names from the local file. Never prints secret values. Do not commit .dev.vars.
`;
}

function resolveWranglerBin(root) {
	let packageJsonPath;
	try {
		packageJsonPath = require.resolve("wrangler/package.json");
	} catch {
		throw new Error(
			"Missing the `wrangler` package. It is a devDependency of @debate-ai/web — run bun install.",
		);
	}
	const pkg = JSON.parse(fs.readFileSync(packageJsonPath, "utf8"));
	const bin = typeof pkg.bin === "string" ? pkg.bin : pkg.bin?.wrangler;
	if (!bin) throw new Error(`wrangler package at ${packageJsonPath} has no bin.wrangler`);
	return path.resolve(path.dirname(packageJsonPath), bin);
}

function uploadToWorker(wranglerBin, file, workerName) {
	const args = buildSecretBulkArgv(file, workerName);
	const result = spawnSync(process.execPath, [wranglerBin, ...args], {
		cwd: appRoot,
		stdio: "inherit",
		env: process.env,
	});
	if (result.error) throw result.error;
	if ((result.status ?? 1) !== 0) {
		const error = new Error(`wrangler secret bulk failed for ${workerName}`);
		error.exitCode = result.status ?? 1;
		throw error;
	}
}

export function main(argv = process.argv.slice(2), { cwd = process.cwd(), log = console.log } = {}) {
	const opts = parseArgs(argv);
	if (opts.help) {
		log(helpText());
		return 0;
	}

	const workers = resolveWorkers(opts.names);
	const file = resolveDevVarsPath({ file: opts.file, cwd });
	const names = loadSecretNames(file);
	log(formatPlan({ file, workers, names, dryRun: opts.dryRun }));

	if (opts.dryRun) return 0;

	const wranglerBin = resolveWranglerBin(appRoot);
	for (const workerName of workers) {
		log(`upload-secrets: wrangler secret bulk --name ${workerName}`);
		uploadToWorker(wranglerBin, file, workerName);
	}
	return 0;
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
	try {
		process.exit(main());
	} catch (error) {
		console.error(`upload-secrets: ${error?.message || error}`);
		process.exit(error?.exitCode || 1);
	}
}
