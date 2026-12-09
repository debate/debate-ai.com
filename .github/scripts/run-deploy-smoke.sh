#!/usr/bin/env bash
# Start the built Worker locally, run the ten critical Puppeteer checks, stop.
# Used as the only hard test gate before Cloudflare migrations / deploy.
# The full Vitest suite is informational and never blocks this path.
set -euo pipefail

APP="${SMOKE_APP:-debate-web}"
APP_DIR="apps/${APP}"
PORT="${SMOKE_PORT:-8787}"
BASE_URL="${SMOKE_BASE_URL:-http://127.0.0.1:${PORT}}"
SMOKE_DIR="${RUNNER_TEMP:-/tmp}/debate-deploy-smoke"
WRANGLER_LOG="${RUNNER_TEMP:-/tmp}/wrangler-smoke.log"
PID_FILE="${RUNNER_TEMP:-/tmp}/wrangler-smoke.pid"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"
APP_ABS="${REPO_ROOT}/${APP_DIR}"
# Absolute path; set by prepare_smoke_wrangler_config next to the config it
# patches (Vite build output preferred) so relative main/assets still resolve.
SMOKE_WRANGLER=""

if [[ ! -d "${APP_ABS}" ]]; then
  echo "::error::Smoke gate: ${APP_DIR} does not exist."
  exit 1
fi

if [[ ! -f "${APP_ABS}/wrangler.jsonc" && ! -f "${APP_ABS}/wrangler.json" && ! -f "${APP_ABS}/wrangler.toml" ]]; then
  echo "Smoke gate: ${APP_DIR} has no Wrangler config — skipping (nothing to smoke)."
  exit 0
fi

if [[ ! -d "${APP_ABS}/dist" && ! -d "${APP_ABS}/dist/client" && ! -d "${APP_ABS}/.vinext" ]]; then
  echo "::error::Smoke gate: ${APP_DIR} has no build output (dist/ or .vinext/). Build before smoking."
  exit 1
fi

cleanup() {
  if [[ -f "${PID_FILE}" ]]; then
    pid="$(cat "${PID_FILE}" || true)"
    if [[ -n "${pid}" ]] && kill -0 "${pid}" 2>/dev/null; then
      # Kill the whole process group when started with setsid; fall back to pid.
      kill -- "-${pid}" 2>/dev/null || kill "${pid}" 2>/dev/null || true
      wait "${pid}" 2>/dev/null || true
    fi
    rm -f "${PID_FILE}"
  fi
  if [[ -n "${SMOKE_WRANGLER}" ]]; then
    rm -f "${SMOKE_WRANGLER}"
  fi
  # Legacy path from older smoke runs (app-root wrangler.smoke.json).
  rm -f "${APP_ABS}/wrangler.smoke.json"
}
trap cleanup EXIT

echo "### Critical deploy tests (5)" >> "${GITHUB_STEP_SUMMARY:-/dev/null}"
echo >> "${GITHUB_STEP_SUMMARY:-/dev/null}"
echo "- App: \`${APP}\`" >> "${GITHUB_STEP_SUMMARY:-/dev/null}"
echo "- Base URL: \`${BASE_URL}\`" >> "${GITHUB_STEP_SUMMARY:-/dev/null}"
echo "- Gate: Build runs only these 5 checks (full Vitest is the Tests workflow)." >> "${GITHUB_STEP_SUMMARY:-/dev/null}"

find_system_chrome() {
  local candidate
  for candidate in \
    "${PUPPETEER_EXECUTABLE_PATH:-}" \
    /usr/bin/google-chrome-stable \
    /usr/bin/google-chrome \
    /usr/local/bin/google-chrome \
    /usr/bin/chromium-browser \
    /usr/bin/chromium \
    /snap/bin/chromium
  do
    if [[ -n "${candidate}" && -x "${candidate}" ]]; then
      printf '%s\n' "${candidate}"
      return 0
    fi
  done
  return 1
}

echo "Installing Puppeteer into ${SMOKE_DIR}"
mkdir -p "${SMOKE_DIR}"
# Isolated install so the workspace lockfile / package.json stay untouched.
# PUPPETEER_CACHE_DIR keeps Chromium on the runner temp volume.
export PUPPETEER_CACHE_DIR="${SMOKE_DIR}/.cache/puppeteer"
mkdir -p "${PUPPETEER_CACHE_DIR}"
export SMOKE_DIR

CHROME_BIN=""
if CHROME_BIN="$(find_system_chrome)"; then
  echo "Smoke gate: using system Chrome at ${CHROME_BIN}"
  export PUPPETEER_EXECUTABLE_PATH="${CHROME_BIN}"
  export PUPPETEER_SKIP_DOWNLOAD=true
else
  echo "Smoke gate: no system Chrome found; Puppeteer will download Chromium"
  unset PUPPETEER_EXECUTABLE_PATH || true
  unset PUPPETEER_SKIP_DOWNLOAD || true
fi

# Explicit package.json so the install root is unambiguous for ESM resolution.
cat >"${SMOKE_DIR}/package.json" <<'EOF'
{
  "name": "debate-deploy-smoke",
  "private": true,
  "type": "module"
}
EOF

# --foreground-scripts + ignore-scripts=false: some runners / npm configs
# deny lifecycle scripts ("allowScripts"), which skips the Chromium download.
# When system Chrome is present we set PUPPETEER_SKIP_DOWNLOAD=true above.
(
  cd "${SMOKE_DIR}"
  npm install --no-fund --no-audit --foreground-scripts --ignore-scripts=false puppeteer@24
)

if [[ -z "${CHROME_BIN}" ]]; then
  # Cap the browser fetch so a stalled CDN cannot hang the deploy gate for hours.
  # (Master CI after #2390/#2396 was observed stuck here indefinitely.)
  if ! (
    cd "${SMOKE_DIR}"
    timeout 420 ./node_modules/.bin/puppeteer browsers install chrome
  ); then
    echo "::warning::Smoke gate: puppeteer browsers install chrome timed out or failed; trying apt chromium"
    if command -v sudo >/dev/null 2>&1; then
      sudo apt-get update -qq
      sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq chromium-browser chromium 2>/dev/null \
        || sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq chromium 2>/dev/null \
        || true
    fi
    if CHROME_BIN="$(find_system_chrome)"; then
      export PUPPETEER_EXECUTABLE_PATH="${CHROME_BIN}"
      echo "Smoke gate: fell back to system Chrome at ${CHROME_BIN}"
    else
      echo "::error::Smoke gate: no Chromium available after puppeteer download failure."
      exit 1
    fi
  fi
fi

# Prove the package resolves from this directory before the gate runs.
(
  cd "${SMOKE_DIR}"
  node --input-type=module -e 'import("puppeteer").then((m) => console.log("puppeteer ok", !!m.default?.launch))'
)

# ESM resolves packages from the importing file's directory, not NODE_PATH.
# Run the smoke script from the temp install so `import "puppeteer"` works.
# deploy-smoke.mjs also re-resolves via SMOKE_DIR as a belt-and-suspenders fallback.
cp "${SCRIPT_DIR}/deploy-smoke.mjs" "${SMOKE_DIR}/deploy-smoke.mjs"

# Build a smoke-only Wrangler config from the Vite/vinext build output when
# present. The Cloudflare Vite plugin emits e.g. dist/server/wrangler.json with
# `main` pointing at the already-bundled Worker (`no_bundle: true`). Pointing
# smoke at apps/*/wrangler.jsonc instead re-bundles worker/index.ts, which
# imports vinext/server/app-router-entry and hits Vite-only virtuals
# (virtual:vinext-rsc-entry / image-adapters / cache-adapters). Do not alias
# those virtuals in Wrangler — use the build-generated config.
#
# Still drop ALL kv_namespaces (incl. id-less DB_BACKUPS_KV). Production
# wrangler.jsonc omits DB_BACKUPS_KV.id (provisioned on first deploy);
# `wrangler dev --remote` refuses to start without one. Smoke never needs KV.
prepare_smoke_wrangler_config() {
  local src=""
  local src_kind=""

  # Prefer the Cloudflare Vite plugin deploy pointer written during build.
  if [[ -f "${APP_ABS}/.wrangler/deploy/config.json" ]]; then
    local deploy_ptr
    deploy_ptr="$(
      node --input-type=module - "${APP_ABS}/.wrangler/deploy/config.json" <<'NODE'
import { readFileSync } from "node:fs";
import path from "node:path";
const deployPath = process.argv[2];
const deploy = JSON.parse(readFileSync(deployPath, "utf8"));
if (typeof deploy.configPath !== "string" || !deploy.configPath) process.exit(2);
process.stdout.write(path.resolve(path.dirname(deployPath), deploy.configPath));
NODE
    )" || deploy_ptr=""
    if [[ -n "${deploy_ptr}" && -f "${deploy_ptr}" ]]; then
      src="${deploy_ptr}"
      src_kind="vite-deploy-config"
    fi
  fi

  # Common vinext / Cloudflare Vite plugin output locations.
  if [[ -z "${src}" ]]; then
    local candidate
    for candidate in \
      "${APP_ABS}/dist/server/wrangler.json" \
      "${APP_ABS}/dist/rsc/wrangler.json" \
      "${APP_ABS}/dist/client/wrangler.json" \
      "${APP_ABS}/dist/wrangler.json"
    do
      if [[ -f "${candidate}" ]]; then
        src="${candidate}"
        src_kind="vite-build-output"
        break
      fi
    done
  fi

  # Last resort: source Wrangler config (non-Vite apps only). vinext apps must
  # use the Vite-emitted config — re-bundling worker/index.ts cannot resolve
  # virtual:vinext-* modules that only Vite generates.
  if [[ -z "${src}" ]]; then
    local uses_vinext=0
    if [[ -f "${APP_ABS}/package.json" ]] && grep -Eq '"vinext"|"@vinext/' "${APP_ABS}/package.json"; then
      uses_vinext=1
    fi
    if [[ "${uses_vinext}" -eq 1 ]]; then
      echo "::error::Smoke gate: vinext app ${APP_DIR} has no Vite-generated wrangler.json (expected dist/server/wrangler.json or .wrangler/deploy/config.json). Run the production vinext/Vite build first; do not point smoke at node_modules/vinext or source wrangler.jsonc."
      exit 1
    fi
    if [[ -f "${APP_ABS}/wrangler.jsonc" ]]; then
      src="${APP_ABS}/wrangler.jsonc"
      src_kind="source-jsonc"
    elif [[ -f "${APP_ABS}/wrangler.json" ]]; then
      src="${APP_ABS}/wrangler.json"
      src_kind="source-json"
    else
      echo "::error::Smoke gate: no wrangler.json(c) or Vite-generated wrangler.json to patch for smoke."
      exit 1
    fi
  fi

  # Keep relative main/assets rooted next to the patched config.
  SMOKE_WRANGLER="$(dirname "${src}")/wrangler.smoke.json"
  echo "Smoke wrangler: source=${src} (${src_kind})"

  node --input-type=module - "${src}" "${SMOKE_WRANGLER}" <<'NODE'
import { readFileSync, writeFileSync } from "node:fs";

const [src, dest] = process.argv.slice(2);
const raw = readFileSync(src, "utf8");
// Strip // and /* */ comments outside of strings (good enough for our jsonc).
let out = "";
let i = 0;
let inStr = false;
let strQuote = "";
let escaped = false;
while (i < raw.length) {
  const ch = raw[i];
  const next = raw[i + 1];
  if (inStr) {
    out += ch;
    if (escaped) escaped = false;
    else if (ch === "\\") escaped = true;
    else if (ch === strQuote) inStr = false;
    i += 1;
    continue;
  }
  if (ch === '"' || ch === "'") {
    inStr = true;
    strQuote = ch;
    out += ch;
    i += 1;
    continue;
  }
  if (ch === "/" && next === "/") {
    i += 2;
    while (i < raw.length && raw[i] !== "\n") i += 1;
    continue;
  }
  if (ch === "/" && next === "*") {
    i += 2;
    while (i < raw.length && !(raw[i] === "*" && raw[i + 1] === "/")) i += 1;
    i += 2;
    continue;
  }
  out += ch;
  i += 1;
}

const config = JSON.parse(out);

function scrubKv(list, label) {
  if (!Array.isArray(list)) return { list, dropped: 0, keptBad: [] };
  // Drop every KV binding for smoke. Remote preview validates `id` even when
  // the binding is unused; local can simulate without the real namespace.
  const dropped = list.length;
  const keptBad = list.filter((b) => b && typeof b === "object" && !b.id);
  return { list: [], dropped, keptBad };
}

let dropped = 0;
const bad = [];

if (Array.isArray(config.kv_namespaces)) {
  const result = scrubKv(config.kv_namespaces, "top");
  dropped += result.dropped;
  bad.push(...result.keptBad.map((b) => b.binding || "(unnamed)"));
  delete config.kv_namespaces;
}

if (config.env && typeof config.env === "object") {
  for (const [envName, envCfg] of Object.entries(config.env)) {
    if (!envCfg || typeof envCfg !== "object") continue;
    if (!Array.isArray(envCfg.kv_namespaces)) continue;
    const result = scrubKv(envCfg.kv_namespaces, envName);
    dropped += result.dropped;
    bad.push(...result.keptBad.map((b) => `${envName}:${b.binding || "(unnamed)"}`));
    delete envCfg.kv_namespaces;
  }
}

if (dropped > 0) {
  console.log(`Smoke wrangler: removed ${dropped} KV binding(s) for smoke (incl. id-less: ${bad.join(", ") || "none"})`);
}

// Belt-and-suspenders: refuse to write a config that still has id-less KV.
function assertNoIdLessKv(cfg, path = "") {
  if (!cfg || typeof cfg !== "object") return;
  if (Array.isArray(cfg.kv_namespaces)) {
    for (const b of cfg.kv_namespaces) {
      if (!b?.id) {
        throw new Error(`smoke config still has id-less KV at ${path || "top"}: ${b?.binding}`);
      }
    }
  }
  if (cfg.env && typeof cfg.env === "object") {
    for (const [name, envCfg] of Object.entries(cfg.env)) {
      assertNoIdLessKv(envCfg, `env.${name}`);
    }
  }
}
assertNoIdLessKv(config);

// Drop Observability destinations (Sentry OTLP, …). They are dashboard
// resources that production uses; remote preview does not need them and they
// have caused noisy startup failures when missing in the account.
if (config.observability && typeof config.observability === "object") {
  for (const key of ["logs", "traces"]) {
    const section = config.observability[key];
    if (section && typeof section === "object" && Array.isArray(section.destinations)) {
      delete section.destinations;
    }
  }
}

if (config.main) {
  console.log(`Smoke wrangler: main=${config.main}${config.no_bundle ? " (no_bundle)" : ""}`);
}
if (config.assets && typeof config.assets === "object" && config.assets.directory) {
  console.log(`Smoke wrangler: assets.directory=${config.assets.directory}`);
}

writeFileSync(dest, `${JSON.stringify(config, null, 2)}\n`);
console.log(`Smoke wrangler config → ${dest}`);
NODE

  if [[ -z "${SMOKE_WRANGLER}" || ! -f "${SMOKE_WRANGLER}" ]]; then
    echo "::error::Smoke gate: failed to write ${SMOKE_WRANGLER:-wrangler.smoke.json}"
    exit 1
  fi
  if node --input-type=module - "${SMOKE_WRANGLER}" <<'NODE'
import { readFileSync } from "node:fs";
const cfg = JSON.parse(readFileSync(process.argv[2], "utf8"));
const stacks = [{ path: "top", kv: cfg.kv_namespaces }];
if (cfg.env) {
  for (const [k, v] of Object.entries(cfg.env)) {
    stacks.push({ path: `env.${k}`, kv: v?.kv_namespaces });
  }
}
for (const s of stacks) {
  if (!Array.isArray(s.kv)) continue;
  for (const b of s.kv) {
    if (!b?.id) {
      console.error(`ASSERT: id-less KV remains in smoke config at ${s.path}: ${b?.binding}`);
      process.exit(1);
    }
  }
}
NODE
  then
    :
  else
    echo "::error::Smoke gate: generated wrangler.smoke.json still has id-less KV"
    exit 1
  fi
}

prepare_smoke_wrangler_config

log_has_fatal_wrangler_error() {
  [[ -f "${WRANGLER_LOG}" ]] || return 1
  # Fail fast instead of waiting out the readiness timeout when wrangler aborts
  # on missing KV id or similar UserErrors. Keep this narrow — a broad
  # "✘ [ERROR]" match can false-positive on retryable remote upload noise.
  # virtual:vinext-* means smoke is still pointing at the raw vinext entry
  # instead of the Vite-built Worker (dist/*/wrangler.json).
  grep -Eq 'must have an "id" field|UserError:|ERROR.*DB_BACKUPS_KV|Missing entry-point|Could not resolve entry|Could not resolve "virtual:vinext|Would you like to continue|Authentication error|login with `wrangler login`|In a non-interactive environment' "${WRANGLER_LOG}" 2>/dev/null
}

log_shows_wrangler_ready() {
  [[ -f "${WRANGLER_LOG}" ]] || return 1
  # Wrangler 3/4 prints "Ready on http://127.0.0.1:PORT" once the proxy listens.
  grep -Eq "Ready on https?://(127\.0\.0\.1|localhost):${PORT}\b|Ready on https?://\[::1\]:${PORT}\b" "${WRANGLER_LOG}" 2>/dev/null
}

# Readiness probe MUST use connect/max timeouts. Master Build run 47514432104
# hung ~6h on Critical deploy tests: first curl got connection-refused, then a
# later attempt connected to a half-ready wrangler/workerd proxy and blocked
# forever (no --max-time). Orphan curl was still alive at cancel. Without a
# deadline we never fall back from --remote to local.
curl_probe() {
  local url="$1"
  # Plain UA for readiness — Googlebot triggers vinext's HTML-limited-bots
  # prerender path (next.config.mjs), which is heavier than we need just to
  # prove the listener is up. Puppeteer checks still use the crawler UA.
  curl -sS \
    --connect-timeout "${SMOKE_CURL_CONNECT_TIMEOUT:-2}" \
    --max-time "${SMOKE_CURL_MAX_TIME:-8}" \
    -A "debate-deploy-smoke-ready/1.0" \
    -o /dev/null \
    -w "%{http_code}" \
    "${url}" 2>/dev/null
}

http_ready() {
  local code
  code="$(curl_probe "${BASE_URL}/" || true)"
  # Any HTTP response means the Worker accepted the connection. 5xx during
  # cold start still counts as "up" for the gate; Puppeteer enforces real OK.
  [[ "${code}" =~ ^[1-5][0-9][0-9]$ ]]
}

tcp_listening() {
  # Bash /dev/tcp: cheap "is anything bound?" check without hanging on HTTP.
  (exec 3<>"/dev/tcp/127.0.0.1/${PORT}") 2>/dev/null
}

start_wrangler() {
  local -a args=("$@")
  cleanup
  # cleanup removes the smoke config; recreate it after stopping the prior process.
  prepare_smoke_wrangler_config
  # Always pass the freshly prepared absolute --config (path can sit under
  # dist/server/ when using the Vite-emitted wrangler.json).
  args+=(--config "${SMOKE_WRANGLER}")
  : >"${WRANGLER_LOG}"
  echo "Starting Worker: bunx wrangler ${args[*]} (cwd=${APP_DIR})"
  (
    cd "${APP_ABS}"
    # CI/non-interactive: never block on wrangler prompts (telemetry, migrations).
    export CI="${CI:-true}"
    export WRANGLER_SEND_METRICS="${WRANGLER_SEND_METRICS:-false}"
    # New session so cleanup can kill the whole tree (bunx → wrangler → workerd).
    if command -v setsid >/dev/null 2>&1; then
      setsid bunx wrangler "${args[@]}" >"${WRANGLER_LOG}" 2>&1 &
    else
      bunx wrangler "${args[@]}" >"${WRANGLER_LOG}" 2>&1 &
    fi
    echo $! >"${PID_FILE}"
  )
}

wait_for_ready() {
  # Wall-clock deadline so a hung HTTP proxy cannot stall the deploy gate.
  # Default 90s matches the old ~45×2s remote budget; override via SMOKE_READY_TIMEOUT_SEC.
  local deadline_sec="${1:-${SMOKE_READY_TIMEOUT_SEC:-90}}"
  local started ready=0
  local last_log_dump=0
  local noted_ready_without_http=0
  started="$(date +%s)"
  echo "Waiting for ${BASE_URL} to accept connections (deadline ${deadline_sec}s)…"
  while true; do
    local now elapsed
    now="$(date +%s)"
    elapsed=$((now - started))
    if (( elapsed >= deadline_sec )); then
      echo "Smoke gate: readiness deadline (${deadline_sec}s) reached"
      break
    fi

    if http_ready; then
      ready=1
      echo "Smoke gate: ${BASE_URL} responded over HTTP after ${elapsed}s"
      break
    fi

    # Ready-on-log alone is not success (proxy can print Ready then hang on
    # fetch). Note it once for the Actions log; keep probing until deadline.
    if [[ "${noted_ready_without_http}" -eq 0 ]] && log_shows_wrangler_ready; then
      noted_ready_without_http=1
      echo "Smoke gate: wrangler reported Ready but HTTP not responding yet (${elapsed}s)"
    fi

    if log_has_fatal_wrangler_error; then
      echo "Smoke gate: wrangler log shows a fatal config/startup error — stopping wait early"
      return 3
    fi
    if [[ -f "${PID_FILE}" ]]; then
      pid="$(cat "${PID_FILE}")"
      if ! kill -0 "${pid}" 2>/dev/null; then
        echo "Smoke gate: wrangler process exited before becoming ready"
        return 2
      fi
    fi

    # Progress breadcrumb so Actions logs are not a single refused curl then silence.
    if (( elapsed - last_log_dump >= 15 )); then
      last_log_dump="${elapsed}"
      local tcp="no"
      if tcp_listening; then tcp="yes"; fi
      echo "Smoke gate: still waiting (${elapsed}s, tcp=${tcp}). Wrangler log tail:"
      tail -n 15 "${WRANGLER_LOG}" 2>/dev/null || true
    fi
    sleep 2
  done
  [[ "${ready}" -eq 1 ]]
}

# Prefer remote bindings (production D1) when Cloudflare auth is already in
# the environment (Configure Cloudflare auth step). Fall back to local if
# remote does not come up — the videos API still returns library data via its
# compact JSON fixture fallback (`video-json-source.ts`), which is enough for
# the data-path check without live D1.
# --config is appended inside start_wrangler after prepare (absolute path).
# Local paths must pass --local: with the Vite-emitted no_bundle Worker config,
# bare `wrangler dev` tries a remote proxy session and fails without a token.
WRANGLER_BASE=(dev --ip 127.0.0.1 --port "${PORT}")
REQUIRE_SQL="false"
TRY_REMOTE=0
if [[ "${DEPLOY_PRODUCTION:-}" == "true" && -n "${CLOUDFLARE_ACCOUNT_ID:-}" ]]; then
  if [[ -n "${CLOUDFLARE_API_TOKEN:-}" || ( -n "${CLOUDFLARE_API_KEY:-}" && -n "${CLOUDFLARE_EMAIL:-}" ) ]]; then
    TRY_REMOTE=1
  fi
fi

if [[ "${TRY_REMOTE}" -eq 1 ]]; then
  echo "Smoke gate: trying wrangler dev --remote (D1 sql preferred)"
  start_wrangler "${WRANGLER_BASE[@]}" --remote
  # 90s wall clock (was 45 attempts × 2s). Curl probes now have --max-time so a
  # half-open remote proxy cannot stall past this and block the local fallback.
  if wait_for_ready "${SMOKE_REMOTE_READY_TIMEOUT_SEC:-90}"; then
    REQUIRE_SQL="true"
    echo "Smoke gate: remote Worker is up (SMOKE_REQUIRE_SQL=true)"
  else
    echo "::warning::Smoke gate: remote wrangler did not become ready; falling back to local."
    tail -n 80 "${WRANGLER_LOG}" || true
    start_wrangler "${WRANGLER_BASE[@]}" --local
    if ! wait_for_ready "${SMOKE_LOCAL_READY_TIMEOUT_SEC:-120}"; then
      echo "::error::Smoke gate: local wrangler also failed to become ready. Last log lines:"
      tail -n 80 "${WRANGLER_LOG}" || true
      exit 1
    fi
  fi
else
  echo "Smoke gate: wrangler dev --local (JSON data-path fallback allowed)"
  start_wrangler "${WRANGLER_BASE[@]}" --local
  if ! wait_for_ready "${SMOKE_LOCAL_READY_TIMEOUT_SEC:-120}"; then
    echo "::error::Smoke gate: timed out waiting for ${BASE_URL}. Last log lines:"
    tail -n 80 "${WRANGLER_LOG}" || true
    exit 1
  fi
fi

echo "Running 5 critical Puppeteer deploy tests…"
export SMOKE_BASE_URL="${BASE_URL}"
export SMOKE_REQUIRE_SQL="${REQUIRE_SQL}"
# Keep Chromium resolution pointed at the cache we populated above.
export PUPPETEER_CACHE_DIR="${PUPPETEER_CACHE_DIR}"
export SMOKE_DIR

set +e
(
  cd "${SMOKE_DIR}"
  node ./deploy-smoke.mjs
)
status=$?
set -e

if [[ "${status}" -ne 0 ]]; then
  echo "::error::Critical deploy tests failed — Cloudflare deploy is blocked."
  echo "**Critical deploy tests failed; deploy blocked.**" >> "${GITHUB_STEP_SUMMARY:-/dev/null}"
  echo "Wrangler log (tail):" >> "${GITHUB_STEP_SUMMARY:-/dev/null}"
  echo '```' >> "${GITHUB_STEP_SUMMARY:-/dev/null}"
  tail -n 40 "${WRANGLER_LOG}" >> "${GITHUB_STEP_SUMMARY:-/dev/null}" || true
  echo '```' >> "${GITHUB_STEP_SUMMARY:-/dev/null}"
  exit "${status}"
fi

echo "**Critical deploy tests: all 5 checks passed.**" >> "${GITHUB_STEP_SUMMARY:-/dev/null}"
echo "Critical deploy gate passed."
