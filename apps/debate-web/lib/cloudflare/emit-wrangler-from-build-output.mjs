#!/usr/bin/env node
/**
 * Vite plugin v2 writes Cloudflare Build Output under `.cloudflare/output/`
 * (not `dist/client` + `dist/server/wrangler.json`). Our CI smoke gate still
 * expects the older shape. Production deploy uses `cf deploy --prebuilt`
 * (`deploy-prebuilt.mjs`); this emit step is for smoke / local tooling.
 *
 * After `vinext build`, this reads `worker.config.json` from Build Output and
 * emits:
 *   - `dist/server/wrangler.json` — no_bundle Worker + bindings + keep_vars
 *   - `.wrangler/deploy/config.json` — pointer smoke/deploy already understand
 *   - `dist/client` → symlink to the Build Output assets directory
 *
 * Binding conversion is intentionally narrow: only the types this app uses.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

function resolveDefaultWorkerDir(root) {
	const outputRoot = path.join(root, ".cloudflare", "output");
	if (!fs.existsSync(outputRoot)) {
		throw new Error(
			`Missing ${path.relative(root, outputRoot)}; run \`vinext build\` before emitting wrangler.json.`,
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
	if (!fs.existsSync(path.join(workerDir, "worker.config.json"))) {
		throw new Error(`Missing worker.config.json in ${path.relative(root, workerDir)}.`);
	}
	return workerDir;
}

function convertEnv(env = {}) {
	const d1_databases = [];
	const r2_buckets = [];
	const kv_namespaces = [];
	const send_email = [];
	const durable_objects = { bindings: [] };
	const ratelimits = [];
	let ai;
	let images;
	let assets;
	let version_metadata;

	for (const [name, binding] of Object.entries(env)) {
		switch (binding?.type) {
			case "d1":
				d1_databases.push({
					binding: name,
					database_name: binding.name,
					database_id: binding.id,
				});
				break;
			case "r2":
				r2_buckets.push({ binding: name, bucket_name: binding.name });
				break;
			case "kv":
				kv_namespaces.push(
					binding.id ? { binding: name, id: binding.id } : { binding: name },
				);
				break;
			case "send-email":
				send_email.push({ name });
				break;
			case "durable-object":
				durable_objects.bindings.push({
					name,
					class_name: binding.exportName,
				});
				break;
			case "ai":
				ai = { binding: name };
				break;
			case "images":
				images = { binding: name };
				break;
			case "assets":
				assets = true;
				break;
			case "version-metadata":
			case "version_metadata":
				version_metadata = { binding: name };
				break;
			case "rate-limit":
			case "ratelimit":
			case "ratelimits":
				ratelimits.push({
					name,
					namespace_id: String(binding.namespace ?? binding.namespace_id),
					simple: binding.simple,
					...(binding.scope ? { scope: binding.scope } : {}),
				});
				break;
			default:
				throw new Error(
					`emit-wrangler: unsupported binding type ${JSON.stringify(binding?.type)} for ${name}`,
				);
		}
	}

	return {
		d1_databases,
		r2_buckets,
		kv_namespaces,
		send_email,
		durable_objects,
		ai,
		images,
		assets,
		version_metadata,
		ratelimits,
	};
}

function migrationsFromExports(exports = {}) {
	const sqlite = [];
	for (const [exportName, spec] of Object.entries(exports)) {
		if (spec?.type !== "durable-object") continue;
		if (spec.storage === "sqlite") sqlite.push(exportName);
		else {
			throw new Error(
				`emit-wrangler: unsupported Durable Object storage ${JSON.stringify(spec.storage)} for ${exportName}`,
			);
		}
	}
	if (sqlite.length === 0) return undefined;
	// Tag must match wrangler.jsonc so Wrangler does not try to re-apply.
	return [{ tag: "v1-debate-rooms", new_sqlite_classes: sqlite }];
}

function relativeFrom(fromDir, target) {
	const rel = path.relative(fromDir, target);
	return rel.startsWith(".") ? rel : `./${rel}`;
}

function ensureSymlink(linkPath, targetPath) {
	fs.mkdirSync(path.dirname(linkPath), { recursive: true });
	try {
		const existing = fs.lstatSync(linkPath);
		if (existing.isSymbolicLink() || existing.isDirectory() || existing.isFile()) {
			fs.rmSync(linkPath, { recursive: true, force: true });
		}
	} catch {
		// missing is fine
	}
	fs.symlinkSync(path.relative(path.dirname(linkPath), targetPath) || ".", linkPath);
}

function main() {
	const workerDir = resolveDefaultWorkerDir(appRoot);
	const workerConfig = JSON.parse(
		fs.readFileSync(path.join(workerDir, "worker.config.json"), "utf8"),
	);
	const bundleDir = path.join(workerDir, "bundle");
	const assetsDir = path.join(workerDir, "assets");
	if (!fs.existsSync(path.join(bundleDir, "index.js"))) {
		throw new Error(`Missing bundled Worker at ${path.relative(appRoot, bundleDir)}/index.js`);
	}
	if (!fs.existsSync(assetsDir)) {
		throw new Error(`Missing assets at ${path.relative(appRoot, assetsDir)}`);
	}

	const converted = convertEnv(workerConfig.env);
	const outDir = path.join(appRoot, "dist", "server");
	fs.mkdirSync(outDir, { recursive: true });

	const wrangler = {
		name: workerConfig.name,
		main: relativeFrom(outDir, path.join(bundleDir, "index.js")),
		no_bundle: true,
		// Wrangler's defaults only match Text/Data/Wasm. With no_bundle the
		// Worker entry's relative imports (`./_next/static/…`, and the
		// dynamic `import("./ssr/index.js")` used for HTML) must be
		// registered as ESModule siblings or workerd fails at startup with
		// `No such module "_next/static/rolldown-runtime-….js"` — and then
		// Durable Object exports like DebateRoomSignal look missing too.
		// `**/*.js` covers root, `_next/`, and `ssr/` under the Build Output
		// bundle directory (the entry's module root).
		rules: [
			{
				type: "ESModule",
				globs: ["**/*.js", "**/*.mjs"],
				fallthrough: true,
			},
		],
		compatibility_date: workerConfig.compatibilityDate,
		compatibility_flags: workerConfig.compatibilityFlags ?? [],
		// Preserve dashboard plaintext vars on deploy (see wrangler.jsonc).
		keep_vars: true,
		limits: workerConfig.limits
			? { cpu_ms: workerConfig.limits.cpuMs ?? workerConfig.limits.cpu_ms }
			: undefined,
		upload_source_maps: false,
		observability: workerConfig.observability
			? {
					enabled: workerConfig.observability.enabled,
					head_sampling_rate: workerConfig.observability.headSamplingRate,
					logs: workerConfig.observability.logs && {
						enabled: workerConfig.observability.logs.enabled,
						head_sampling_rate: workerConfig.observability.logs.headSamplingRate,
						persist: workerConfig.observability.logs.persist,
						invocation_logs: workerConfig.observability.logs.invocationLogs,
						destinations: workerConfig.observability.logs.destinations,
					},
					traces: workerConfig.observability.traces && {
						enabled: workerConfig.observability.traces.enabled,
						persist: workerConfig.observability.traces.persist,
						head_sampling_rate: workerConfig.observability.traces.headSamplingRate,
						destinations: workerConfig.observability.traces.destinations,
					},
				}
			: undefined,
		assets: converted.assets
			? {
					directory: relativeFrom(outDir, assetsDir),
					binding: "ASSETS",
				}
			: undefined,
		d1_databases: converted.d1_databases,
		r2_buckets: converted.r2_buckets,
		kv_namespaces: converted.kv_namespaces,
		send_email: converted.send_email.length ? converted.send_email : undefined,
		ai: converted.ai,
		images: converted.images,
		version_metadata: converted.version_metadata,
		durable_objects: converted.durable_objects.bindings.length
			? converted.durable_objects
			: undefined,
		ratelimits: converted.ratelimits.length ? converted.ratelimits : undefined,
		migrations: migrationsFromExports(workerConfig.exports),
	};

	const wranglerPath = path.join(outDir, "wrangler.json");
	fs.writeFileSync(wranglerPath, `${JSON.stringify(wrangler, null, 2)}\n`);

	const deployDir = path.join(appRoot, ".wrangler", "deploy");
	fs.mkdirSync(deployDir, { recursive: true });
	fs.writeFileSync(
		path.join(deployDir, "config.json"),
		`${JSON.stringify({ configPath: relativeFrom(deployDir, wranglerPath) }, null, 2)}\n`,
	);

	ensureSymlink(path.join(appRoot, "dist", "client"), assetsDir);

	console.log(
		`emit-wrangler: wrote ${path.relative(appRoot, wranglerPath)} ` +
			`(main → Build Output bundle, assets → ${path.relative(appRoot, assetsDir)}, dist/client symlink)`,
	);
}

main();
