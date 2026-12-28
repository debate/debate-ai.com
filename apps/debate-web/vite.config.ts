import vinext from "vinext";
import { kvDataAdapter } from "@vinext/cloudflare/cache/kv-data-adapter";
import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig, parseAst, type Plugin, type Rolldown, lazyPlugins } from "vite-plus";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import { createRequire } from "module";
import { devDocsCodeGraph, helpDocsMdx } from "@debate-ai/help-docs/vite";
import { BRAND_ASSET_NPM_PREFIX, BRAND_ASSET_PATH_PREFIX, brandAssetKey } from "./lib/brand-assets/index";
import { keepOnnxruntimeDynamicImport } from "./lib/vite/onnxruntime-dynamic-import.js";

const appDir = path.resolve(import.meta.dirname);
const require = createRequire(import.meta.url);

/**
 * react-reason-editor bundles react-player, which ships dash.js as a
 * prebuilt, already-minified chunk (`dist/dash.all.min-*.js`). That file
 * carries a top-level `export` *and* bare `exports` references, so rolldown
 * reads it as ESM and warns that `exports` resolves to a free global
 * (COMMONJS_VARIABLE_IN_ESM). dash.js guards those references at runtime and
 * the file is published output of a dependency, so there is nothing to fix
 * from here — recognise it and drop it rather than print it on every build.
 */
const isVendoredDashPlayerNoise = (log: Rolldown.RolldownLog) =>
  log.code === "COMMONJS_VARIABLE_IN_ESM" &&
  [log.id, ...(log.ids ?? []), log.message].some(
    (text) => text?.includes("react-reason-editor") && text.includes("dash.all.min"),
  );

/**
 * react-reason-editor's code blocks register every highlight.js grammar
 * (`import { all } from "lowlight"`) — about 190 languages and ~870 kB of
 * the /doc Workspace chunk, most of it grammars like Mathematica, ISBL and
 * 1C that a debate doc never contains. This swaps that one import for
 * lowlight's `common` set (~37 languages: JS/TS, Python, Java, C/C++, Go,
 * Rust, SQL, shell, JSON, Markdown, …). A block in a language outside it is
 * still shown, just auto-highlighted: tiptap's lowlight plugin falls back to
 * `highlightAuto` for a language that is not registered.
 */
function reasonEditorCommonGrammars(): Plugin {
  const allImport = /import\{([^}]*?)\ball as (\w+)([^}]*)\}from"lowlight"/;
  return {
    name: "debate:reason-editor-common-grammars",
    enforce: "pre",
    transform(code, id) {
      if (!id.includes("react-reason-editor/dist/") || !code.includes('from"lowlight"')) return null;
      const next = code.replace(allImport, 'import{$1common as $2$3}from"lowlight"');
      return next === code ? null : { code: next, map: null };
    },
  };
}

/**
 * `api2client` (pulled in by `qwksearch-api-client`) statically imports its
 * Node-only codegen (`dist/generate-*.js`: spawn, fs, createRequire, …) from
 * its browser entry. In the client build Vite externalizes those `node:*`
 * imports to an empty module and warns on every build; the codegen never runs
 * in a browser. So for the client environment only, each `node:*` import from
 * inside api2client resolves to a stub whose exports throw if called. The
 * Worker environments keep the real modules (wrangler's `nodejs_compat`).
 * Mirrors apps/debate-browser-ext/vite/stub-node-builtins.ts.
 */
function stubApi2clientNodeBuiltins(): Plugin {
  const importerPattern = /[\\/]node_modules[\\/](?:\.bun[\\/][^\\/]+[\\/]node_modules[\\/])?api2client[\\/]/;
  const prefix = "\0stub-node:";
  const names = [
    "spawn", "readFileSync", "existsSync", "writeFileSync", "readdirSync", "statSync",
    "createRequire", "resolve", "join", "pathToFileURL",
  ];
  return {
    name: "debate:stub-api2client-node-builtins",
    enforce: "pre",
    applyToEnvironment: (env) => env.name === "client",
    resolveId(source, importer) {
      if (source.startsWith("node:") && importer && importerPattern.test(importer)) return prefix + source;
      return null;
    },
    load(id) {
      if (!id.startsWith(prefix)) return null;
      const fn = `() => { throw new Error(${JSON.stringify(`${id.slice(prefix.length)} is not available in the browser`)}); }`;
      return `${names.map((n) => `export const ${n} = ${fn};`).join("\n")}\nexport default {};\n`;
    },
  };
}

/**
 * @moonshine-ai/moonshine-js (the speech-to-text engine use-voice-control
 * loads) ships one prebuilt `dist/moonshine.min.js` with onnxruntime-web
 * 1.22.0 bundled inside it. That bundled runtime keeps ORT's fallback of
 * `new URL("ort-wasm-simd-threaded.jsep.wasm", import.meta.url)` — a file
 * that sits next to ORT's own dist, not moonshine's, so Vite cannot resolve
 * it and warns on every build; at runtime the URL would 404 under
 * /_next/static/chunks/.
 *
 * Moonshine never reaches that fallback in practice: creating a model sets
 * `ort.env.wasm.wasmPaths` to its `BASE_ASSET_PATH.ONNX_RUNTIME` (the
 * matching onnxruntime-web@1.22.0 dist on jsDelivr) first. This points the
 * fallback at that same base, read out of the bundle itself, so the JS and
 * WASM always come from the same ORT build. The WASM Vite does emit
 * (`_next/static/media/ort-wasm-simd-threaded.jsep.*.wasm`) belongs to
 * @huggingface/transformers' own onnxruntime-web, a different version, and
 * is deliberately not reused here.
 */
function moonshineOrtWasmBase(): Plugin {
  const fallback = /new URL\(("ort-wasm[\w.-]*\.wasm"),import\.meta\.url\)/g;
  const ortBase = /ONNX_RUNTIME:"(https:\/\/[^"]+\/)"/;
  return {
    name: "debate:moonshine-ort-wasm-base",
    enforce: "pre",
    transform(code, id) {
      if (!/[\\/]@moonshine-ai[\\/]moonshine-js[\\/]dist[\\/]moonshine\.min\.js$/.test(id)) return null;
      const base = ortBase.exec(code)?.[1];
      if (!base) return null;
      const next = code.replace(fallback, (_, file) => `new URL(${file},${JSON.stringify(base)})`);
      return next === code ? null : { code: next, map: null };
    },
  };
}

/**
 * onnxruntime-web (Transformers.js / Kokoro; also the copy Moonshine vendors)
 * loads its WASM glue with a webpackIgnore-tagged dynamic `import(url)`.
 * Rolldown ignores webpackIgnore and stubs that as "Cannot find module as
 * expression is too dynamic", so no ORT backend comes up. Re-tag those
 * imports with `@vite-ignore` so the runtime URL stays a real dynamic
 * import. Pair with `@debate-ai/editor`'s `preferEmbeddedOrtWasm` for
 * Kokoro's happy path.
 */
function onnxruntimeKeepDynamicImport(): Plugin {
  return {
    name: "debate:onnxruntime-keep-dynamic-import",
    enforce: "pre",
    transform(code, id) {
      if (!id.includes("onnxruntime-web") || !code.includes("webpackIgnore")) return null;
      const next = keepOnnxruntimeDynamicImport(code);
      return next === code ? null : { code: next, map: null };
    },
  };
}

/**
 * Cloudflare caps a Worker at 64 MiB uncompressed (`Total Upload` in the
 * wrangler output), and every `.wasm` file in dist/server is uploaded as a
 * Worker module. The SSR build compiles the card Read aloud Kokoro worker
 * (`new Worker(new URL("./kokoro-worker.ts", import.meta.url))` in
 * @debate-ai/editor) too, and that pulls in Transformers.js's 21 MiB
 * `ort-wasm-simd-threaded.jsep.wasm`, a third of the whole upload. At
 * 63.85 MiB the deploy began failing with Cloudflare's opaque
 * `An unknown error has occurred [code: 10002]` on the versions endpoint.
 *
 * ONNX Runtime only ever runs in the browser (the client build keeps its own
 * copy of this file), and on the server the reference is a `new URL(...)`
 * string that nothing fetches. So the server environments drop the file.
 */
/**
 * The same build also compiles every Web Worker the client code starts (the
 * Kokoro worker, 2.1 MiB, and the editor's 230 KiB worker) into
 * `dist/server/ssr/_next/static/workers/`, byte-identical to the client's
 * copies. Nothing on the server imports them (a Worker isolate cannot start a
 * Web Worker), but the generated wrangler config uploads every `.js` file under
 * dist/server as a module, so they count against the cap too.
 */
function serverDropsOrtWasm(): Plugin {
  const ortWasm = /(^|\/)ort-wasm[\w.-]*\.wasm$/;
  const webWorkerChunk = /(^|\/)_next\/static\/workers\/[^/]+\.js$/;
  const isServer = (name?: string) => name === "ssr" || name === "rsc";
  const drop = (outDir: string | undefined, bundle: Rolldown.OutputBundle) => {
    for (const fileName of Object.keys(bundle)) {
      if (!ortWasm.test(fileName) && !webWorkerChunk.test(fileName)) continue;
      delete bundle[fileName];
      if (outDir) fs.rmSync(path.join(outDir, fileName), { force: true });
    }
  };
  return {
    name: "debate:server-drops-ort-wasm",
    enforce: "post",
    generateBundle(_options, bundle) {
      if (isServer(this.environment?.name)) drop(undefined, bundle);
    },
    // A worker sub-build can emit its assets after this plugin's
    // generateBundle has run, so sweep the written output as well.
    writeBundle(options, bundle) {
      if (!isServer(this.environment?.name)) return;
      drop(options.dir, bundle);
      if (options.dir) fs.rmSync(path.join(options.dir, "_next/static/workers"), { recursive: true, force: true });
    },
  };
}

/**
 * Shiki ships a TextMate grammar per language as its own chunk. Fumadocs'
 * rehype-code pulls the full registry into the SSR graph (~7 MiB, 200+
 * modules: emacs-lisp, cpp, wolfram, …) even though docs highlighting runs
 * at Vite build time and Synergy Slayer SQL MDX disables rehype-code on the
 * Worker. With `no_bundle`, every unused grammar still counts toward
 * Cloudflare's 63.9 MiB upload cap (code 10027).
 *
 * Detect grammars by their frozen `displayName` JSON payload and delete them
 * from the server environments only — the client build keeps them for any
 * browser highlighter.
 */
function isShikiGrammarChunkCode(code: string): boolean {
  const head = code.slice(0, 500);
  return head.includes("displayName") && head.includes("JSON.parse") && head.includes("Object.freeze");
}

function serverDropsShikiLangChunks(): Plugin {
  const isServer = (name?: string) => name === "ssr" || name === "rsc";
  const dropFromBundle = (outDir: string | undefined, bundle: Rolldown.OutputBundle) => {
    for (const [fileName, item] of Object.entries(bundle)) {
      if (item.type !== "chunk" || !fileName.endsWith(".js")) continue;
      if (!isShikiGrammarChunkCode(item.code)) continue;
      delete bundle[fileName];
      if (outDir) fs.rmSync(path.join(outDir, fileName), { force: true });
    }
  };
  const sweepDir = (dir: string) => {
    const walk = (current: string) => {
      for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
        const full = path.join(current, entry.name);
        if (entry.isDirectory()) {
          walk(full);
          continue;
        }
        if (!entry.name.endsWith(".js")) continue;
        let head = "";
        try {
          const fd = fs.openSync(full, "r");
          const buf = Buffer.alloc(500);
          const n = fs.readSync(fd, buf, 0, 500, 0);
          fs.closeSync(fd);
          head = buf.subarray(0, n).toString("utf8");
        } catch {
          continue;
        }
        if (!isShikiGrammarChunkCode(head)) continue;
        fs.rmSync(full, { force: true });
      }
    };
    walk(dir);
  };
  return {
    name: "debate:server-drops-shiki-lang-chunks",
    enforce: "post",
    generateBundle(_options, bundle) {
      if (isServer(this.environment?.name)) dropFromBundle(undefined, bundle);
    },
    writeBundle(options, bundle) {
      if (!isServer(this.environment?.name)) return;
      dropFromBundle(options.dir, bundle);
      if (options.dir) sweepDir(options.dir);
    },
  };
}

/**
 * Packages that only ever run in the browser, but that the server bundle still
 * reaches through a client component's lazy `import()`: Moonshine (speech to
 * text, 2.1 MiB with its own ONNX Runtime), kokoro-js (read aloud, 2.1 MiB with
 * Transformers.js), loro-crdt (the editor's live collaboration, a 3.5 MiB wasm
 * module) and tinyld (the editor's translate language detection, 0.7 MiB).
 * Server rendering never calls them: they load from effects and clicks.
 *
 * In the server environments each resolves to a stub with the package's own
 * export names, read from the file the real resolution picks, so every import
 * still links. Every export is the same inert value: property reads return it
 * again, and calling or constructing it throws. The browser build is untouched
 * and keeps loading each one lazily from the static assets.
 */
// mermaid (and its elkjs / cytoscape diagram engines) only run in the browser
// on /docs/dev code graphs. The SSR build still emitted those chunks into
// dist/server, and with no_bundle every `.js` counts against the Worker cap.
//
// react-reason-editor (+ html-to-docx, react-reason-editor-sidebar) only runs
// after a click: docs suggest-edit mode and the /doc research workspace. Both
// call sites already SSR-stub their lazy loaders, but any leftover static edge
// into these packages used to leave ~4.5 MiB of Worker modules
// (suggest-edits-editor ~2.7 MiB, html-to-docx.esm ~1.8 MiB) and push Total
// Upload over Cloudflare's 63.9 MiB cap (code 10027).
const BROWSER_ONLY_PACKAGES = [
  "@moonshine-ai/moonshine-js",
  "kokoro-js",
  "loro-crdt",
  "tinyld",
  "mermaid",
  "elkjs",
  "cytoscape",
  "react-reason-editor",
  "react-reason-editor-sidebar",
  "html-to-docx",
];

function exportNamesOf(file: string, seen = new Set<string>()): Set<string> {
  const names = new Set<string>();
  if (seen.has(file)) return names;
  seen.add(file);
  const program = parseAst(fs.readFileSync(file, "utf8")) as unknown as { body: any[] };
  const relative = (spec: string) =>
    ["", ".js", ".mjs", "/index.js"].map((ext) => path.resolve(path.dirname(file), spec + ext)).find((f) => fs.existsSync(f) && fs.statSync(f).isFile());
  const nameOf = (node: { type: string; name?: string; value?: unknown }) => (node.type === "Identifier" ? node.name! : String(node.value));
  for (const node of program.body) {
    if (node.type === "ExportNamedDeclaration") {
      const declaration = node.declaration;
      if (declaration?.type === "VariableDeclaration") {
        for (const d of declaration.declarations) if (d.id.type === "Identifier") names.add(d.id.name);
      } else if (declaration?.id) {
        names.add(declaration.id.name);
      }
      for (const specifier of node.specifiers ?? []) names.add(nameOf(specifier.exported));
    } else if (node.type === "ExportDefaultDeclaration") {
      names.add("default");
    } else if (node.type === "ExportAllDeclaration") {
      if (node.exported) names.add(nameOf(node.exported));
      else if (String(node.source.value).startsWith(".")) {
        const target = relative(String(node.source.value));
        if (target) for (const name of exportNamesOf(target, seen)) if (name !== "default") names.add(name);
      }
    }
  }
  return names;
}

function serverStubsBrowserOnlyPackages(): Plugin {
  const prefix = "\0browser-only:";
  const isServer = (name?: string) => name === "ssr" || name === "rsc";
  // Stylesheet side-effects stay real (or empty) CSS — parseAst cannot read
  // them, and CSS under dist/server is not uploaded as a Worker module anyway.
  const isStyle = (source: string) => /\.(?:css|scss|sass|less)(?:$|\?)/.test(source);
  const matches = (source: string) =>
    isStyle(source) ? undefined : BROWSER_ONLY_PACKAGES.find((pkg) => source === pkg || source.startsWith(`${pkg}/`));
  return {
    name: "debate:server-stubs-browser-only-packages",
    enforce: "pre",
    applyToEnvironment: (env) => isServer(env.name),
    async resolveId(source, importer, options) {
      const pkg = matches(source);
      if (!pkg) return null;
      const resolved = await this.resolve(source, importer, { ...options, skipSelf: true });
      if (!resolved || resolved.external) return null;
      return `${prefix}${pkg}\0${resolved.id.split("?")[0]}`;
    },
    load(id) {
      if (!id.startsWith(prefix)) return null;
      const [pkg, file] = id.slice(prefix.length).split("\0");
      let names: string[] = [];
      try {
        names = [...exportNamesOf(file)];
      } catch {
        // Non-JS or unreadable entry: a default stub is enough for linking.
        names = ["default"];
      }
      const message = JSON.stringify(`${pkg} runs only in the browser and is not part of the Worker bundle`);
      const valid = /^[A-Za-z_$][\w$]*$/;
      return [
        `const fail = () => { throw new Error(${message}); };`,
        `const stub = new Proxy(function browserOnly() {}, {`,
        `  get: (_target, key) => (key === "then" || typeof key === "symbol" ? undefined : stub),`,
        `  apply: fail,`,
        `  construct: fail,`,
        `});`,
        ...names.filter((n) => n !== "default").map((n) => (valid.test(n) ? `export const ${n} = stub;` : `export { stub as ${JSON.stringify(n)} };`)),
        `export default stub;`,
      ].join("\n");
    },
  };
}

/**
 * vinext defines `typeof window` as `"object"` for the client environment so
 * server-only branches drop out of the page bundles. Vite builds Web Workers
 * with that same client define, but a worker has no `window`: in the card
 * Read aloud Kokoro worker, Transformers.js's `typeof window !== "undefined"
 * && window.document !== undefined` browser check folded to a bare
 * `window.document`, and the worker died with "window is not defined" before
 * it could load the model (the Settings Download button showed exactly that).
 *
 * This worker-only plugin runs after vite:define has merged the defines into
 * the worker's rolldown options and takes the `typeof window` one back out,
 * so worker code sees the real `typeof window` (`"undefined"`).
 */
function workerKeepsTypeofWindow(): Plugin {
  return {
    name: "debate:worker-keeps-typeof-window",
    enforce: "post",
    options(options) {
      const define = options.transform?.define;
      if (define && "typeof window" in define) delete define["typeof window"];
    },
  };
}

/**
 * Minifier settings for the two server environments (rsc and ssr), which make
 * up the Worker.
 *
 * workerd keeps the source text of every module in the Worker's upload in the
 * isolate's heap, whether or not a request ever imports it. V8 stores a string
 * in one byte per character only while every character fits in Latin-1; one
 * CJK word, emoji or math symbol anywhere in a module makes it two bytes per
 * character. Measured with `wrangler dev` before this: 360 of the ~1,370
 * server modules were two-byte, 78 MB of an estimated 87 MB, and the isolate
 * sat at 141 MB of heap before its first request. That is over the Workers
 * 128 MB limit, so production isolates were being thrown away and every
 * request paid a cold start (2.5 to 5.8 s, even for a redirect).
 *
 * `asciiOnly` makes the minifier write those characters as `\u` escapes, which
 * keeps each module one-byte. Tagged template text is left as written (its
 * raw form is observable), so a module can still end up two-byte through one.
 * The browser bundles keep their literal characters: over the network the
 * UTF-8 form is smaller than the escapes.
 */
const serverMinify = { compress: true, mangle: true, codegen: { asciiOnly: true } } as const;

/**
 * The site's static files (favicons, apple-touch-icon.png, site.webmanifest,
 * …) live at the top of `app/` rather than in a `public/` folder, but Vite
 * only serves `publicDir` verbatim — so anything in `app/` that is not a
 * Next metadata convention (favicon.ico is; apple-touch-icon.png is not)
 * 404'd. This serves every top-level non-source file in `app/` at the site
 * root, exactly as if it sat in `public/`: straight off disk in dev, and
 * emitted into the client build (`dist/client`, which Cloudflare serves as
 * static assets) otherwise. Source files (.ts/.tsx/.js/.css/…) are never
 * exposed, with one exception: `app/service-worker.js` is a built asset
 * (produced by `build:sw`) that must be served at `/service-worker.js`, so it
 * is included in the list and emitted like any other root asset. It is
 * excluded from the service worker's own precache list by `generate.cjs`.
 *
 * `ROOT_ASSETS` adds files that live in a package rather than in `app/` but
 * must still be served at the site root (`/logo.png` — the app itself
 * imports it from `@debate-ai/icons/brand`, but the offline file list and
 * external consumers link the root URL; `/debate-openapi.yml` — the spec the
 * `@debate-ai/api-client` SDK is generated from, loaded by the /api Scalar
 * reference).
 */
const APP_SOURCE_EXT = /\.(?:[cm]?[jt]sx?|mdx?|css|scss|sass|less)$/i;
const CONTENT_TYPES: Record<string, string> = {
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".svg": "image/svg+xml",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".webmanifest": "application/manifest+json",
  ".json": "application/json",
  ".txt": "text/plain",
  ".xml": "application/xml",
  ".yml": "text/yaml",
  ".yaml": "text/yaml",
};

const ROOT_ASSETS: Record<string, string> = {
  "logo.png": path.resolve(appDir, "../../packages/platform/debate-icons/brand/logo.png"),
  "debate-openapi.yml": path.resolve(
    appDir,
    "../../packages/platform/debate-api-client/debate-openapi.yml",
  ),
  // Read by the Worker through the ASSETS binding (lib/authors/author-repository.ts)
  // instead of being compiled into a 2.2 MiB Worker module.
  "_data/authors-snapshot.json": path.resolve(appDir, "lib/authors/authors-snapshot.json"),
  // Synergy Slayer journal seed (~1.5 MiB). Source lives under
  // packages/platform/debate-help-docs/journal-mdx/ (outside the Vite/RSC graph); the
  // Worker reads it through ASSETS to fill missing D1 slugs — never as a module.
  "_data/synergy-slayer-mdx-seed.json": path.resolve(
    appDir,
    "../../packages/platform/debate-help-docs/journal-mdx/seed.json",
  ),
  // NDT school history (~360 KB). Empty D1 auto-seeds via ASSETS on first
  // `/api/rankings/ndt-history` (lib/rankings/ndt-school-history-seed.ts).
  "_data/ndt-school-history.json": path.resolve(
    appDir,
    "../../packages/rankings/debate-rankings/data/ndt-school-history.json",
  ),
  // HS policy tournament archive (~1.7 MB, the3nr 1982-2015). Empty D1 auto-seeds
  // via ASSETS on first `/api/rankings/hs-archive` (lib/rankings/hs-archive-store.ts).
  "_data/hs-tournament-archive.json": path.resolve(
    appDir,
    "../../packages/rankings/debate-rankings/data/hs-tournament-archive.json",
  ),
  // College Parli derived season tables. Empty D1 auto-seeds via ASSETS on
  // first `/api/rankings/college-parli` (lib/rankings/college-parli-seed.ts).
  "_data/college-parli-rankings.json": path.resolve(
    appDir,
    "../../packages/rankings/debate-rankings/data/college-parli-rankings.json",
  ),
  // Tournament heatmap gazetteer (~532 KiB). Fetched by the client
  // (city-coordinates.ts); never compiled into a Worker module.
  "_data/us-cities-by-state.json": path.resolve(
    appDir,
    "../../packages/tournaments/debate-tournaments/src/ui/heatmap/us-cities-by-state.json",
  ),
};

function appStaticFiles(): Plugin {
  const dir = path.join(appDir, "app");
  const appFiles = () =>
    fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((e) => e.isFile() && !e.name.startsWith("."))
      .map((e) => e.name)
      .filter((name) => !APP_SOURCE_EXT.test(name) || name === "service-worker.js");
  const list = () => [...appFiles(), ...Object.keys(ROOT_ASSETS)];
  const source = (name: string) => ROOT_ASSETS[name] ?? path.join(dir, name);
  let publicDir = "";
  const inPublic = (name: string) => !!publicDir && fs.existsSync(path.join(publicDir, name));

  return {
    name: "app-static-files",
    configResolved(config) {
      publicDir = config.publicDir;
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const name = decodeURIComponent((req.url ?? "").split("?")[0].replace(/^\//, ""));
        if (!name || name.includes("/") || inPublic(name) || !list().includes(name)) return next();
        const type = CONTENT_TYPES[path.extname(name).toLowerCase()];
        if (type) res.setHeader("Content-Type", type);
        fs.createReadStream(source(name)).pipe(res);
      });
    },
    generateBundle() {
      if (this.environment?.name !== "client") return;
      for (const name of list()) {
        if (inPublic(name)) continue;
        this.emitFile({ type: "asset", fileName: name, source: fs.readFileSync(source(name)) });
      }
    },
  };
}

/**
 * vinext's `optimize-imports` prefers the package `"node"` export condition.
 * lucide-react points that at its CJS barrel (`exports.X = …`), which the
 * ESM barrel walker cannot parse, so every `import { Icon } from "lucide-react"`
 * is skipped and the RSC/SSR graph keeps pulling the full package.
 *
 * Rewrite those imports to per-icon ESM files before vinext runs (same
 * environments vinext optimizes: rsc + ssr). No bun patch of lucide-react.
 */
function lucideDeepImports(): Plugin {
  type LucideExport = { file: string; isNamespace: boolean };
  let byExport: Map<string, LucideExport> | null = null;
  const lucideInNodeModules = /[\\/](?:\.bun[\\/][^\\/]+[\\/]node_modules[\\/])?lucide-react[\\/]/;

  const loadMap = (): Map<string, LucideExport> => {
    if (byExport) return byExport;
    const pkgDir = path.dirname(require.resolve("lucide-react/package.json"));
    const barrelPath = path.join(pkgDir, "dist/esm/lucide-react.mjs");
    const barrel = fs.readFileSync(barrelPath, "utf8");
    const map = new Map<string, LucideExport>();
    const nsImport = barrel.match(/import\s*\*\s*as\s+(\w+)\s+from\s*["'](\.\/icons\/[^"']+)["']/);
    const nsExport = barrel.match(/export\s*\{\s*(\w+)\s+as\s+icons\s*\}/);
    if (nsImport && nsExport && nsImport[1] === nsExport[1]) {
      map.set("icons", {
        file: path.join(pkgDir, "dist/esm", nsImport[2].replace(/^\.\//, "")),
        isNamespace: true,
      });
    }
    for (const match of barrel.matchAll(/export\s*\{([^}]+)\}\s*from\s*["'](\.\/icons\/[^"']+)["']/g)) {
      const file = path.join(pkgDir, "dist/esm", match[2].replace(/^\.\//, ""));
      for (const part of match[1].split(",")) {
        const alias = part.trim().match(/^default\s+as\s+(\w+)$/);
        if (alias) map.set(alias[1], { file, isNamespace: false });
      }
    }
    byExport = map;
    return map;
  };

  const parserLang = (id: string): "ts" | "tsx" | "jsx" => {
    const clean = id.split(/[?#]/, 1)[0].toLowerCase();
    if (clean.endsWith(".tsx")) return "tsx";
    if (clean.endsWith(".ts") || clean.endsWith(".mts") || clean.endsWith(".cts")) return "ts";
    return "jsx";
  };

  return {
    name: "debate:lucide-deep-imports",
    enforce: "pre",
    applyToEnvironment: (env) => env.name === "rsc" || env.name === "ssr",
    transform: {
      filter: {
        id: {
          include: /\.(?:[cm]?[jt]sx?|mjs)$/,
          exclude: lucideInNodeModules,
        },
        code: /lucide-react/,
      },
      handler(code, id) {
        if (!code.includes("lucide-react") || !code.includes("from")) return null;
        let ast: ReturnType<typeof parseAst>;
        try {
          ast = parseAst(code, { lang: parserLang(id) });
        } catch {
          return null;
        }
        const map = loadMap();
        const replacements: { start: number; end: number; text: string }[] = [];
        for (const node of ast.body) {
          if (node.type !== "ImportDeclaration") continue;
          const source = typeof node.source?.value === "string" ? node.source.value : null;
          if (source !== "lucide-react") continue;
          if (node.importKind === "type") continue;

          const lines: string[] = [];
          const typeNames: string[] = [];
          let ok = true;
          for (const spec of node.specifiers) {
            if (spec.type !== "ImportSpecifier") {
              ok = false;
              break;
            }
            const imported =
              spec.imported.type === "Identifier"
                ? spec.imported.name
                : typeof (spec.imported as { value?: string }).value === "string"
                  ? (spec.imported as { value: string }).value
                  : null;
            if (imported === null) {
              ok = false;
              break;
            }
            const local = spec.local.name;
            if (spec.importKind === "type") {
              typeNames.push(imported === local ? imported : `${imported} as ${local}`);
              continue;
            }
            const entry = map.get(imported);
            if (!entry) {
              ok = false;
              break;
            }
            if (entry.isNamespace) {
              lines.push(`import * as ${local} from ${JSON.stringify(entry.file)}`);
            } else {
              lines.push(`import ${local} from ${JSON.stringify(entry.file)}`);
            }
          }
          if (!ok) continue;
          if (typeNames.length > 0) {
            lines.push(`import type { ${typeNames.join(", ")} } from "lucide-react"`);
          }
          if (lines.length === 0) continue;
          const start = (node as { start: number }).start;
          const end = (node as { end: number }).end;
          replacements.push({ start, end, text: lines.join(";\n") + ";" });
        }
        if (replacements.length === 0) return null;
        let next = code;
        for (const { start, end, text } of replacements.sort((a, b) => b.start - a.start)) {
          next = next.slice(0, start) + text + next.slice(end);
        }
        return next === code ? null : { code: next, map: null };
      },
    },
  };
}

/**
 * Logos, wordmarks and icon sets are served from R2 rather than shipped in the
 * build (lib/brand-assets). Every image imported from these folders becomes a
 * `/brand-assets/<path>.<hash>.<ext>` URL string, the shape a plain Vite asset
 * import already has, so no call site changes. vinext's `next/image` import
 * rewrite still supplies width and height; only its `?vinext-image-url` half is
 * answered here. The same goes for the store badges react-app-store-buttons
 * inlines as `data:` URIs. Each file is staged under `dist/brand-assets/` for
 * `.github/scripts/upload-brand-assets.mjs` instead of being emitted. Build
 * only: `vinext dev` serves the files from disk as before.
 */
const PACKAGES_DIR = path.resolve(appDir, "../../packages");
// Domain folders moved these packages; brand-asset keys stay packages-relative
// without the domain prefix so existing R2 objects keep matching. The jsDelivr
// fallback restores the domain folder (`brandAssetRepoPath`).
const BRAND_ASSET_DIRS = [
  "platform/debate-icons",
  "rankings/school-rank/colleges",
  "rankings/school-rank/high-schools",
].map(
  (dir) => path.join(PACKAGES_DIR, dir) + path.sep,
);
const BRAND_IMAGE = /\.(?:png|svg|webp|jpe?g|gif|avif|ico)$/i;
const DATA_URI_PACKAGES = [{ name: "react-app-store-buttons", dist: /[\\/]react-app-store-buttons[\\/]dist[\\/]/ }];
const BRAND_ASSET_STAGING_DIR = path.join(appDir, "dist/brand-assets");

function brandAssetsToR2(): Plugin {
  const prefix = "\0brand-asset:";
  const imageUrlQuery = "?vinext-image-url";
  const staged = new Set<string>();
  const sha8 = (data: Buffer) => crypto.createHash("sha256").update(data).digest("hex").slice(0, 8);
  const stage = (sourcePath: string, data: Buffer) => {
    const key = brandAssetKey(sourcePath, sha8(data));
    if (!staged.has(key)) {
      const dest = path.join(BRAND_ASSET_STAGING_DIR, key);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, data);
      staged.add(key);
    }
    return BRAND_ASSET_PATH_PREFIX + key;
  };
  const isBrandFile = (file: string) => BRAND_IMAGE.test(file) && BRAND_ASSET_DIRS.some((dir) => file.startsWith(dir));
  const dataUri = /(["'`])data:image\/(png|svg\+xml|webp|jpeg|gif)(;base64)?,((?:(?!\1)[^\\])*)\1/g;
  const extOf: Record<string, string> = { png: "png", "svg+xml": "svg", webp: "webp", jpeg: "jpg", gif: "gif" };
  return {
    name: "debate:brand-assets-to-r2",
    apply: "build",
    enforce: "pre",
    async resolveId(source, importer, options) {
      const viaImageUrl = source.endsWith(imageUrlQuery);
      const bare = viaImageUrl ? source.slice(0, -imageUrlQuery.length) : source;
      if (bare.includes("?") || !BRAND_IMAGE.test(bare)) return null;
      const file = path.isAbsolute(bare)
        ? bare
        : (await this.resolve(bare, importer, { ...options, skipSelf: true }))?.id.split("?")[0];
      return file && isBrandFile(path.normalize(file)) ? prefix + path.normalize(file) : null;
    },
    load(id) {
      if (!id.startsWith(prefix)) return null;
      const file = id.slice(prefix.length);
      this.addWatchFile(file);
      const sourcePath = path
        .relative(PACKAGES_DIR, file)
        .split(path.sep)
        .join("/")
        .replace(/^(?:platform|rankings)\//, "");
      return `export default ${JSON.stringify(stage(sourcePath, fs.readFileSync(file)))};`;
    },
    transform(code, id) {
      const pkg = DATA_URI_PACKAGES.find((p) => p.dist.test(id));
      if (!pkg || !code.includes("data:image/")) return null;
      const next = code.replace(dataUri, (_match, quote: string, type: string, base64: string | undefined, payload: string) => {
        const data = base64 ? Buffer.from(payload, "base64") : Buffer.from(decodeURIComponent(payload), "utf8");
        return quote + stage(`${BRAND_ASSET_NPM_PREFIX}${pkg.name}/image.${extOf[type]}`, data) + quote;
      });
      return next === code ? null : { code: next, map: null };
    },
  };
}

export default defineConfig({
  define: {
    __USE_LIBSQL__: false,
  },
  // Web Workers (the card Read aloud Kokoro worker in @debate-ai/editor) are
  // built as ES modules: the default iife format drops `import.meta`, which
  // Transformers.js / ONNX Runtime Web use to find their wasm, and can't
  // code-split. `workerKeepsTypeofWindow` undoes vinext's client-only
  // `typeof window` define, which a worker would otherwise inherit.
  worker: { format: "es", plugins: () => [workerKeepsTypeofWindow()] },
  build: {
    // Never inline assets as `data:` URIs. vinext's next/image shim decides
    // whether to route a source through `/_vinext/image` by checking whether
    // the src ends in `.svg`, so any icon Vite inlined (default: everything
    // under 4 KB) was sent to the optimizer as `data:image/svg+xml,…`, which
    // it rejects with 400 — the icon silently rendered as a broken image.
    // Emitting every asset as a real file keeps that extension check working.
    assetsInlineLimit: 0,
    // The /doc route's chunk (Workspace-*.js, 7,520 kB minified as of this
    // commit) is the whole embedded research workspace: research-agent-ui's
    // chat/search/reader plus react-reason-editor's ProseMirror/Tiptap editor,
    // its sidebar and KaTeX. Both halves render on the same screen, so
    // splitting them further changes how many requests fetch that payload but
    // not how much of it /doc needs (its highlight.js grammars are already cut
    // to the common set by `reasonEditorCommonGrammars` above) — and the route is already behind `lazy()`
    // (see app/doc/ResearchAgentEmbed.tsx), which is the one thing the default
    // warning has to suggest. The speech models that *can* load later already
    // do, as their own chunks (moonshine, kokoro, ~2.1 MB each).
    //
    // So the default 500 kB reported the same known chunk on every build and
    // told us nothing. This limit sits just above the measured size instead:
    // it stays quiet for what we knowingly ship and trips the moment that
    // chunk grows. Actually shrinking it means trimming what the workspace
    // pulls in, which is work in research-agent-ui and react-reason-editor,
    // not a bundler setting here.
    chunkSizeWarningLimit: 8000,
    // Disable sourcemaps to stay under Cloudflare Workers' 15 MB gzipped limit
    sourcemap: false,
    rolldownOptions: {
      onLog(level, log, defaultHandler) {
        if (isVendoredDashPlayerNoise(log)) return;
        defaultHandler(level, log);
      },
    },
  },
  plugins: lazyPlugins(() => [
    appStaticFiles(),
    reasonEditorCommonGrammars(),
    stubApi2clientNodeBuiltins(),
    moonshineOrtWasmBase(),
    onnxruntimeKeepDynamicImport(),
    serverDropsOrtWasm(),
    serverDropsShikiLangChunks(),
    serverStubsBrowserOnlyPackages(),
    brandAssetsToR2(),
    // Compiles packages/platform/debate-help-docs/content into the modules the /docs
    // routes (app/docs) render.
    helpDocsMdx(),
    // Scans packages/* at build time into the /docs/dev/packages code graphs.
    devDocsCodeGraph(),
    // Before vinext optimize-imports: rewrite lucide barrels to ESM icon files.
    lucideDeepImports(),
    // vinext deploy refuses ISR/caching apps that would fall back to the
    // per-isolate memory cache. KV (`VINEXT_KV_CACHE`) is the persistent
    // backend; cloudflare.config.ts / wrangler.jsonc declare the binding.
    vinext({
      cache: {
        data: kvDataAdapter(),
      },
    }),
    cloudflare({
      viteEnvironment: { name: "rsc", childEnvironments: ["ssr"] },
    }),
  ]),
  resolve: {
    alias: {
      "@": appDir,
      "@emotion/is-prop-valid": require.resolve("@emotion/is-prop-valid"),
      "@better-auth/kysely-adapter": path.resolve(appDir, "lib/stubs/kysely-adapter.ts"),
      // linkedom (and jsdom) treat `canvas` as an optional peer and require it
      // lazily, falling back to a no-op shim when it is missing. It is a native
      // `.node` addon that cannot run on Workers, and the rsc build fails
      // outright trying to parse the binary, so always resolve it to our own
      // copy of that shim.
      canvas: path.resolve(appDir, "lib/stubs/canvas.ts"),
    },
    dedupe: [
      "react",
      "react-dom",
      "react/jsx-runtime",
      "react-server-dom-webpack",
      // Keep a single ProseMirror instance across the app: debate-editor
      // (the Debate Editor engine) is the only consumer today, but a duplicate
      // ProseMirror module breaks its schema/plugin identity checks the
      // moment anything else in the tree also depends on prosemirror-*.
      "prosemirror-model",
      "prosemirror-state",
      "prosemirror-view",
      "prosemirror-transform",
      "prosemirror-keymap",
      // The /docs routes run Fumadocs inside this app's root layout, whose
      // ThemeProvider comes from @debate-ai/webview's copy of next-themes. One
      // copy means Fumadocs' theme toggle reads and writes that same context.
      "next-themes",
    ],
  },
  optimizeDeps: {
    include: ["@emotion/is-prop-valid"],
  },
  environments: {
    ssr: {
      build: { rolldownOptions: { output: { minify: serverMinify, sourcemap: false } } },
    },
    rsc: {
      build: { rolldownOptions: { output: { minify: serverMinify, sourcemap: false } } },
      optimizeDeps: {
        // react-reason-editor → novel → react-tweet, whose `react-server`
        // entry does `import swr from "swr"`; swr's react-server build has no
        // default export, so pre-bundling it for rsc fails and `vinext dev`
        // dies before serving anything. Nothing renders tweets on the server.
        exclude: ["react-tweet"],
      },
    },
    client: {
      build: { rolldownOptions: { output: { sourcemap: false } } },
    },
  },
  ssr: {
    external: ["@libsql/client"],
    noExternal: [
      "better-auth",
      "better-auth-cloudflare",
      "@better-auth/infra",
      // Workspace packages ship TypeScript sources, so they always have to be
      // bundled rather than externalized to the Cloudflare runtime.
      "reason-editor",
      "@debate-ai/webview",
      "@debate-ai/card-parser",
      "debate-card-search",
      "@debate-ai/editor",
      "@debate-ai/flow-ebb",
      "@debate-ai/flow2",
      "@debate-ai/round",
      "@debate-ai/timer",
      "@debate-ai/tournaments",
      "@debate-ai/rankings",
      "@debate-ai/videos",
      "@debate-ai/help-docs",
    ],
  },
});
