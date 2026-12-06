#!/usr/bin/env bash
# Regression: readiness curl must not hang when a port accepts TCP but never
# answers HTTP (the failure mode that stalled master Build 47514432104).
set -euo pipefail

PORT="${SMOKE_PORT:-18787}"
CONNECT_TIMEOUT="${SMOKE_CURL_CONNECT_TIMEOUT:-1}"
MAX_TIME="${SMOKE_CURL_MAX_TIME:-2}"
LISTEN_PID=""

cleanup() {
  if [[ -n "${LISTEN_PID}" ]] && kill -0 "${LISTEN_PID}" 2>/dev/null; then
    kill "${LISTEN_PID}" 2>/dev/null || true
    wait "${LISTEN_PID}" 2>/dev/null || true
  fi
}
trap cleanup EXIT

# Accept TCP, never write an HTTP response.
python3 - "${PORT}" <<'PY' &
import socket, sys
port = int(sys.argv[1])
s = socket.socket()
s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
s.bind(("127.0.0.1", port))
s.listen(1)
conn, _ = s.accept()
# Hold the connection open longer than curl --max-time.
import time
time.sleep(30)
conn.close()
s.close()
PY
LISTEN_PID=$!
sleep 0.3

start="$(date +%s)"
set +e
code="$(
  curl -sS \
    --connect-timeout "${CONNECT_TIMEOUT}" \
    --max-time "${MAX_TIME}" \
    -A "debate-deploy-smoke-ready/1.0" \
    -o /dev/null \
    -w "%{http_code}" \
    "http://127.0.0.1:${PORT}/" 2>/dev/null
)"
curl_status=$?
set -e
elapsed=$(( $(date +%s) - start ))

echo "curl exit=${curl_status} http_code=${code:-none} elapsed=${elapsed}s"

if (( elapsed > MAX_TIME + CONNECT_TIMEOUT + 3 )); then
  echo "FAIL: curl hung longer than max-time budget (${elapsed}s)"
  exit 1
fi

if [[ "${code}" =~ ^[1-5][0-9][0-9]$ ]]; then
  echo "FAIL: expected no HTTP success from black-hole listener, got ${code}"
  exit 1
fi

echo "OK: readiness curl timed out instead of hanging"
