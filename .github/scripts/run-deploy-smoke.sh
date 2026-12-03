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
# Written next to the real config so relative paths (main, assets) still resolve.
SMOKE_WRANGLER="${APP_DIR}/wrangler.smoke.json"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

if [[ ! -d "${APP_DIR}" ]]; then
  echo "::error::Smoke gate: ${APP_DIR} does not exist."
  exit 1
fi

if [[ ! -f "${APP_DIR}/wrangler.jsonc" && ! -f "${APP_DIR}/wrangler.json" && ! -f "${APP_DIR}/wrangler.toml" ]]; then
  echo "Smoke gate: ${APP_DIR} has no Wrangler config — skipping (nothing to smoke)."
  exit 0
fi

if [[ ! -d "${APP_DIR}/dist" && ! -d "${APP_DIR}/dist/client" && ! -d "${APP_DIR}/.vinext" ]]; then
  echo "::error::Smoke gate: ${APP_DIR} has no build output (dist/ or .vinext/). Build before smoking."
  exit 1
fi

cleanup() {
  if [[ -f "${PID_FILE}" ]]; then
    pid="$(cat "${PID_FILE}" || true)"
    if [[ -n "${pid}" ]] && kill -0 "${pid}" 2>/dev/null; then
      kill "${pid}" 2>/dev/null || true
      wait "${pid}" 2>/dev/null || true
    fi
    rm -f "${PID_FILE}"
  fi
  rm -f "${SMOKE_WRANGLER}"
}
trap cleanup EXIT

echo "### Critical deploy tests (10)" >> "${GITHUB_STEP_SUMMARY:-/dev/null}"
echo >> "${GITHUB_STEP_SUMMARY:-/dev/null}"
echo "- App: \`${APP}\`" >> "${GITHUB_STEP_SUMMARY:-/dev/null}"
echo "- Base URL: \`${BASE_URL}\`" >> "${GITHUB_STEP_SUMMARY:-/dev/null}"
echo "- Gate: only these 10 checks block migrate/deploy; full Vitest does not." >> "${GITHUB_STEP_SUMMARY:-/dev/null}"

echo "Installing Puppeteer into ${SMOKE_DIR}"
mkdir -p "${SMOKE_DIR}"
# Isolated install so the workspace lockfile / package.json stay untouched.
# PUPPETEER_CACHE_DIR keeps Chromium on the runner temp volume.
export PUPPETEER_CACHE_DIR="${SMOKE_DIR}/.cache/puppeteer"
mkdir -p "${PUPPETEER_CACHE_DIR}"
(
  cd "${SMOKE_DIR}"
  npm init -y >/dev/null 2>&1
  # --foreground-scripts + ignore-scripts=false: some runners / npm configs
  # deny lifecycle scripts ("allowScripts"), which skips the Chromium download.
  npm install --no-fund --no-audit --foreground-scripts --ignore-scripts=false puppeteer@24
  # Explicit browser fetch covers the case where postinstall was still skipped
  # (npm "allowScripts" / ignore-scripts denials leave the package importable
  # but without Chromium).
  ./node_modules/.bin/puppeteer browsers install chrome
)

# ESM resolves packages from the importing file's directory, not NODE_PATH.
# Run the smoke script from the temp install so `import "puppeteer"` works.
cp "${SCRIPT_DIR}/deploy-smoke.mjs" "${SMOKE_DIR}/deploy-smoke.mjs"

# Build a smoke-only Wrangler config: drop KV bindings that lack an `id`.
# Production wrangler.jsonc intentionally omits DB_BACKUPS_KV.id (provisioned
# on first deploy); `wrangler dev --remote` refuses to start without one.
# Smoke tests never touch that binding — omitting it is safe and keeps both
# remote and local paths startable.
prepare_smoke_wrangler_config() {
  local src=""
  if [[ -f "${APP_DIR}/wrangler.jsonc" ]]; then
    src="${APP_DIR}/wrangler.jsonc"
  elif [[ -f "${APP_DIR}/wrangler.json" ]]; then
    src="${APP_DIR}/wrangler.json"
  else
    echo "::error::Smoke gate: no wrangler.json(c) to patch for smoke."
    exit 1
  fi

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

function dropIdLessKv(list) {
  if (!Array.isArray(list)) return list;
  const kept = list.filter((b) => b && typeof b === "object" && b.id);
  return kept;
}

let dropped = 0;
if (Array.isArray(config.kv_namespaces)) {
  const before = config.kv_namespaces.length;
  config.kv_namespaces = dropIdLessKv(config.kv_namespaces);
  dropped += before - config.kv_namespaces.length;
  if (config.kv_namespaces.length === 0) delete config.kv_namespaces;
}

if (config.env && typeof config.env === "object") {
  for (const envCfg of Object.values(config.env)) {
    if (!envCfg || typeof envCfg !== "object") continue;
    if (!Array.isArray(envCfg.kv_namespaces)) continue;
    const before = envCfg.kv_namespaces.length;
    envCfg.kv_namespaces = dropIdLessKv(envCfg.kv_namespaces);
    dropped += before - envCfg.kv_namespaces.length;
    if (envCfg.kv_namespaces.length === 0) delete envCfg.kv_namespaces;
  }
}

if (dropped > 0) {
  console.log(`Smoke wrangler: dropped ${dropped} KV binding(s) without id`);
}

writeFileSync(dest, `${JSON.stringify(config, null, 2)}\n`);
console.log(`Smoke wrangler config → ${dest}`);
NODE
}

prepare_smoke_wrangler_config

start_wrangler() {
  local -a args=("$@")
  cleanup
  # cleanup removes the smoke config; recreate it after stopping the prior process.
  prepare_smoke_wrangler_config
  : >"${WRANGLER_LOG}"
  echo "Starting Worker: bunx wrangler ${args[*]} (cwd=${APP_DIR})"
  (
    cd "${APP_DIR}"
    bunx wrangler "${args[@]}" >"${WRANGLER_LOG}" 2>&1 &
    echo $! >"${PID_FILE}"
  )
}

wait_for_ready() {
  local attempts="${1:-60}"
  local ready=0
  echo "Waiting for ${BASE_URL} to accept connections…"
  for _ in $(seq 1 "${attempts}"); do
    if curl -fsS -A "Googlebot/2.1" "${BASE_URL}/" -o /dev/null; then
      ready=1
      break
    fi
    if [[ -f "${PID_FILE}" ]]; then
      pid="$(cat "${PID_FILE}")"
      if ! kill -0 "${pid}" 2>/dev/null; then
        return 2
      fi
    fi
    sleep 2
  done
  [[ "${ready}" -eq 1 ]]
}

# Prefer remote bindings (production D1) when Cloudflare auth is already in
# the environment (Configure Cloudflare auth step). Fall back to local if
# remote does not come up — the videos API still returns library data via its
# JSON fallback, which is enough for the data-path check.
WRANGLER_BASE=(dev --ip 127.0.0.1 --port "${PORT}" --config wrangler.smoke.json)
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
  if wait_for_ready 45; then
    REQUIRE_SQL="true"
    echo "Smoke gate: remote Worker is up (SMOKE_REQUIRE_SQL=true)"
  else
    echo "::warning::Smoke gate: remote wrangler did not become ready; falling back to local."
    tail -n 40 "${WRANGLER_LOG}" || true
    start_wrangler "${WRANGLER_BASE[@]}"
    if ! wait_for_ready 60; then
      echo "::error::Smoke gate: local wrangler also failed to become ready. Last log lines:"
      tail -n 80 "${WRANGLER_LOG}" || true
      exit 1
    fi
  fi
else
  echo "Smoke gate: wrangler dev local (JSON data-path fallback allowed)"
  start_wrangler "${WRANGLER_BASE[@]}"
  if ! wait_for_ready 60; then
    echo "::error::Smoke gate: timed out waiting for ${BASE_URL}. Last log lines:"
    tail -n 80 "${WRANGLER_LOG}" || true
    exit 1
  fi
fi

echo "Running 10 critical Puppeteer deploy tests…"
export SMOKE_BASE_URL="${BASE_URL}"
export SMOKE_REQUIRE_SQL="${REQUIRE_SQL}"
# Keep Chromium resolution pointed at the cache we populated above.
export PUPPETEER_CACHE_DIR="${PUPPETEER_CACHE_DIR}"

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

echo "**Critical deploy tests: all 10 checks passed.**" >> "${GITHUB_STEP_SUMMARY:-/dev/null}"
echo "Critical deploy gate passed."
