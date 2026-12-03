#!/usr/bin/env bash
# Start the built Worker locally, run the five Puppeteer smoke checks, stop.
# Used as a hard gate before Cloudflare migrations / deploy.
set -euo pipefail

APP="${SMOKE_APP:-debate-web}"
APP_DIR="apps/${APP}"
PORT="${SMOKE_PORT:-8787}"
BASE_URL="${SMOKE_BASE_URL:-http://127.0.0.1:${PORT}}"
SMOKE_DIR="${RUNNER_TEMP:-/tmp}/debate-deploy-smoke"
WRANGLER_LOG="${RUNNER_TEMP:-/tmp}/wrangler-smoke.log"
PID_FILE="${RUNNER_TEMP:-/tmp}/wrangler-smoke.pid"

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
}
trap cleanup EXIT

echo "### Deploy smoke gate" >> "${GITHUB_STEP_SUMMARY:-/dev/null}"
echo >> "${GITHUB_STEP_SUMMARY:-/dev/null}"
echo "- App: \`${APP}\`" >> "${GITHUB_STEP_SUMMARY:-/dev/null}"
echo "- Base URL: \`${BASE_URL}\`" >> "${GITHUB_STEP_SUMMARY:-/dev/null}"

echo "Installing Puppeteer into ${SMOKE_DIR}"
mkdir -p "${SMOKE_DIR}"
# Isolated install so the workspace lockfile / package.json stay untouched.
(
  cd "${SMOKE_DIR}"
  npm init -y >/dev/null 2>&1
  npm install --no-fund --no-audit puppeteer@24
)

start_wrangler() {
  local -a args=("$@")
  cleanup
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

echo "Running five Puppeteer smoke tests…"
export SMOKE_BASE_URL="${BASE_URL}"
export SMOKE_REQUIRE_SQL="${REQUIRE_SQL}"
export NODE_PATH="${SMOKE_DIR}/node_modules${NODE_PATH:+:${NODE_PATH}}"

set +e
node "$(dirname "$0")/deploy-smoke.mjs"
status=$?
set -e

if [[ "${status}" -ne 0 ]]; then
  echo "::error::Deploy smoke gate failed — Cloudflare deploy is blocked."
  echo "**Deploy smoke gate failed; deploy blocked.**" >> "${GITHUB_STEP_SUMMARY:-/dev/null}"
  echo "Wrangler log (tail):" >> "${GITHUB_STEP_SUMMARY:-/dev/null}"
  echo '```' >> "${GITHUB_STEP_SUMMARY:-/dev/null}"
  tail -n 40 "${WRANGLER_LOG}" >> "${GITHUB_STEP_SUMMARY:-/dev/null}" || true
  echo '```' >> "${GITHUB_STEP_SUMMARY:-/dev/null}"
  exit "${status}"
fi

echo "**Deploy smoke gate: all 5 checks passed.**" >> "${GITHUB_STEP_SUMMARY:-/dev/null}"
echo "Smoke gate passed."
