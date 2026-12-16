#!/usr/bin/env node
/**
 * Deploy Vite plugin v2 Build Output with `cf deploy --prebuilt`.
 *
 * Wrangler 4.17x+ refuses `wrangler deploy` when `.cloudflare/output` exists
 * ("Please run `cf deploy` instead"). Workers Builds and local post-build
 * deploys must use this path — not bare `wrangler deploy`.
 *
 * Optional `--name <worker>` (or `deploy.json` → `productionWorkerName` when
 * `--use-deploy-json-name` is set) rewrites the Build Output Worker name
 * before upload so GitHub Actions can ship `debate-ai-com` while
 * `cloudflare.config.ts` / Workers Builds keep `d-ebate-app`.
 *
 * Usage (from apps/debate-web, after `bun run build`):
 *   node lib/cloudflare/deploy-prebuilt.mjs
 *   node lib/cloudflare/deploy-prebuilt.mjs --use-deploy-json-name
 *   node lib/cloudflare/deploy-prebuilt.mjs --name debate-ai-com
 *   node lib/cloudflare/deploy-prebuilt.mjs --dry-run
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const require = createRequire(path.join(appRoot, "package.json"));

function parseArgs(argv) {
	const out = { name: undefined, useDeployJsonName: false, dryRun: false, force: false };
	for (let i = 0; i < argv.length; i++) {
		const arg = argv[i];
		if (arg === "--name") {
			out.name = argv[++i];
			if (!out.name) throw new Error("--name requires a Worker name");
		} else if (arg.startsWith("--name=")) {
			out.name = arg.slice("--name=".length);
		} else if (arg === "--use-deploy-json-name") {
			out.useDeployJsonName = true;
		} else if (arg === "--dry-run") {
			out.dryRun = true;
		} else if (arg === "--force") {
			out.force = true;
		} else if (arg === "--help" || arg === "-h") {
			out.help = true;
		} else {
			throw new Error(`Unknown argument: ${arg}`);
		}
	}
	return out;
}

function resolveLatestWorkerDir(root) {
	const outputRoot = path.join(root, ".cloudflare", "output");
	if (!fs.existsSync(outputRoot)) {
		throw new Error(
			`Missing ${path.relative(root, outputRoot)}; run \`bun run build\` before deploy:prebuilt.`,
		);
	}
	const versions = fs
		.readdirSync(outputRoot, { withFileTypes: true })
		.filter((e) => e.isDirectory() && /^v\d+$/.test(e.name))
		.map((e) => e.name)
		.sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));
	if (versions.length === 0) {
		throw new Error(`No Build Output version under ${path.relative(root, outputRoot)}.`);
	}
	const workerDir = path.join(outputRoot, versions[versions.length - 1], "workers", "default");
	const configPath = path.join(workerDir, "worker.config.json");
	if (!fs.existsSync(configPath)) {
		throw new Error(`Missing worker.config.json in ${path.relative(root, workerDir)}.`);
	}
	return { workerDir, configPath, version: versions[versions.length - 1] };
}

function readDeployJsonName(root) {
	const deployPath = path.join(root, "deploy.json");
	if (!fs.existsSync(deployPath)) return undefined;
	const parsed = JSON.parse(fs.readFileSync(deployPath, "utf8"));
	const name = parsed?.productionWorkerName;
	if (typeof name !== "string" || name.length === 0) {
		throw new Error(`${path.relative(root, deployPath)} has no productionWorkerName string.`);
	}
	return name;
}

/**
 * Rewrite the Build Output Worker name (and same-script Durable Object
 * `worker` refs) so `cf deploy --prebuilt` uploads under that script name.
 * Returns the previous name when a rename happened.
 */
export function renameBuildOutputWorker(root, newName) {
	if (typeof newName !== "string" || newName.length === 0) {
		throw new Error("renameBuildOutputWorker requires a non-empty Worker name");
	}
	const { configPath } = resolveLatestWorkerDir(root);
	const config = JSON.parse(fs.readFileSync(configPath, "utf8"));
	const previous = config.name;
	if (typeof previous !== "string" || previous.length === 0) {
		throw new Error(`worker.config.json at ${path.relative(root, configPath)} has no name`);
	}
	if (previous === newName) return { previous, renamed: false, configPath };

	config.name = newName;
	for (const binding of Object.values(config.env ?? {})) {
		if (!binding || typeof binding !== "object") continue;
		if (binding.type === "durable-object" && binding.worker === previous) {
			binding.worker = newName;
		}
	}
	fs.writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`);
	return { previous, renamed: true, configPath };
}

function resolveCfBin(root) {
	let packageJsonPath;
	try {
		packageJsonPath = require.resolve("cf/package.json");
	} catch {
		throw new Error(
			"Missing the `cf` package. It is a devDependency of @debate-ai/web — run bun install.",
		);
	}
	const pkg = JSON.parse(fs.readFileSync(packageJsonPath, "utf8"));
	const bin = typeof pkg.bin === "string" ? pkg.bin : pkg.bin?.cf;
	if (!bin) throw new Error(`cf package at ${packageJsonPath} has no bin.cf`);
	return path.resolve(path.dirname(packageJsonPath), bin);
}

function shouldForce(explicit) {
	if (explicit) return true;
	// Workers Builds / GitHub Actions: non-interactive; allow replacing an
	// active traffic split without a TTY prompt.
	return Boolean(process.env.CI || process.env.WORKERS_CI || process.env.CF_PAGES);
}

export function buildCfDeployArgv({ dryRun = false, force = false } = {}) {
	const args = ["deploy", "--prebuilt"];
	if (dryRun) args.push("--dry-run");
	if (shouldForce(force)) args.push("--force");
	return args;
}

function main(argv = process.argv.slice(2)) {
	const opts = parseArgs(argv);
	if (opts.help) {
		console.log(`Usage: node lib/cloudflare/deploy-prebuilt.mjs [options]

Options:
  --name <worker>           Rewrite Build Output name before deploy
  --use-deploy-json-name    Use deploy.json productionWorkerName as --name
  --dry-run                 Pass through to cf deploy --dry-run
  --force                   Pass --force (also on when CI/WORKERS_CI is set)
`);
		return;
	}

	let targetName = opts.name;
	if (opts.useDeployJsonName) {
		const fromJson = readDeployJsonName(appRoot);
		if (targetName && targetName !== fromJson) {
			throw new Error(
				`--name ${targetName} conflicts with deploy.json productionWorkerName ${fromJson}`,
			);
		}
		targetName = fromJson;
	}

	if (targetName) {
		const result = renameBuildOutputWorker(appRoot, targetName);
		if (result.renamed) {
			console.log(
				`deploy-prebuilt: renamed Build Output Worker ${result.previous} → ${targetName}`,
			);
		} else {
			console.log(`deploy-prebuilt: Build Output Worker already named ${targetName}`);
		}
	} else {
		const { configPath } = resolveLatestWorkerDir(appRoot);
		const name = JSON.parse(fs.readFileSync(configPath, "utf8")).name;
		console.log(`deploy-prebuilt: deploying Build Output Worker ${name}`);
	}

	const cfBin = resolveCfBin(appRoot);
	const args = buildCfDeployArgv({ dryRun: opts.dryRun, force: opts.force });
	console.log(`deploy-prebuilt: ${process.execPath} ${cfBin} ${args.join(" ")}`);

	const result = spawnSync(process.execPath, [cfBin, ...args], {
		cwd: appRoot,
		stdio: "inherit",
		env: process.env,
	});
	if (result.error) throw result.error;
	process.exit(result.status ?? 1);
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
	try {
		main();
	} catch (error) {
		console.error(`deploy-prebuilt: ${error?.message || error}`);
		process.exit(1);
	}
}
