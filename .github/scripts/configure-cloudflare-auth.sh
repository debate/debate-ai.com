#!/usr/bin/env bash
# Picks one Cloudflare auth method for the deploy job and verifies it before
# migrate / R2 / wrangler deploy burn minutes on Authentication error 10000.
#
# Wrangler prefers Global API Key + email over an API token when both are set
# (see @cloudflare/workers-auth getAuthFromEnv). So this script exports only
# one method into GITHUB_ENV and clears the other.
#
# Preferred (CI): CLOUDFLARE_API_TOKEN + CLOUDFLARE_ACCOUNT_ID
# Legacy:         CLOUDFLARE_API_KEY + CLOUDFLARE_EMAIL + CLOUDFLARE_ACCOUNT_ID
set -euo pipefail

API_BASE="https://api.cloudflare.com/client/v4"

trim() {
  # GitHub secret pastes often leave a trailing newline or spaces.
  printf '%s' "${1:-}" | tr -d '\r\n' | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//'
}

ACCOUNT_ID="$(trim "${CLOUDFLARE_ACCOUNT_ID:-}")"
TOKEN="$(trim "${CLOUDFLARE_API_TOKEN:-}")"
API_KEY="$(trim "${CLOUDFLARE_API_KEY:-}")"
EMAIL="$(trim "${CLOUDFLARE_EMAIL:-}")"

if [[ -z "${GITHUB_ENV:-}" ]]; then
  echo "::error::configure-cloudflare-auth.sh must run in GitHub Actions (GITHUB_ENV is unset)."
  exit 1
fi

if ! command -v jq >/dev/null 2>&1; then
  echo "::error::jq is required by configure-cloudflare-auth.sh but was not found on this runner."
  exit 1
fi

# Mask trimmed values (GitHub only auto-masks the raw secret strings).
for v in "${ACCOUNT_ID}" "${TOKEN}" "${API_KEY}" "${EMAIL}"; do
  [[ -n "${v}" ]] && echo "::add-mask::${v}"
done

if [[ -z "${ACCOUNT_ID}" ]]; then
  echo "::error::CLOUDFLARE_ACCOUNT_ID is missing. Set the GitHub Actions secret to the Cloudflare account that owns D1 database debate-ai-db (database_id fedaf7ca-66e8-4f8c-9650-53ef56aa5979 in apps/debate-web/wrangler.jsonc)."
  exit 1
fi

if [[ ! "${ACCOUNT_ID}" =~ ^[0-9a-fA-F]{32}$ ]]; then
  echo "::error::CLOUDFLARE_ACCOUNT_ID must be a 32-character hex string (got ${#ACCOUNT_ID} characters). Copy it from the dashboard URL or the account Overview page."
  exit 1
fi

{
  echo "CLOUDFLARE_ACCOUNT_ID<<EOF_CF_ACCOUNT"
  printf '%s\n' "${ACCOUNT_ID}"
  echo "EOF_CF_ACCOUNT"
} >> "${GITHUB_ENV}"

print_fix_help() {
  echo "Fix GitHub Actions secrets for debate/debate-ai.com:"
  echo "  Preferred:"
  echo "    CLOUDFLARE_API_TOKEN  = API Token (dash.cloudflare.com → My Profile → API Tokens → Create Token)"
  echo "      Permissions: Account → D1 → Edit, Account → Workers Scripts → Edit,"
  echo "                   Account → Workers R2 Storage → Edit (for build-archive / brand uploads)."
  echo "      Account Resources: include the account that owns debate-ai-db."
  echo "    CLOUDFLARE_ACCOUNT_ID = that account's 32-char hex id"
  echo "    Leave CLOUDFLARE_API_KEY and CLOUDFLARE_EMAIL unset (or empty) when using a token."
  echo "  Legacy:"
  echo "    CLOUDFLARE_API_KEY    = Global API Key (My Profile → API Tokens → View Global API Key) — 37 hex chars"
  echo "    CLOUDFLARE_EMAIL      = the Cloudflare login email for that Global API Key"
  echo "    CLOUDFLARE_ACCOUNT_ID = account id as above"
  echo "  Do not put an API Token into CLOUDFLARE_API_KEY."
  echo "  If the job uses a GitHub Environment, its secrets override repository secrets."
}

# cf_get <url> <header...>  → sets HTTP_CODE and BODY
cf_get() {
  local url="$1"; shift
  local out
  out="$(curl -sS --max-time 20 -w '\n%{http_code}' "$@" "${url}" || true)"
  HTTP_CODE="$(printf '%s\n' "${out}" | tail -n1)"
  BODY="$(printf '%s\n' "${out}" | sed '$d')"
}

body_ok() {
  printf '%s' "${BODY}" | jq -e '.success == true' >/dev/null 2>&1
}

fail_auth() {
  local first_code
  first_code="$(printf '%s' "${BODY}" | jq -r '.errors[0].code // empty' 2>/dev/null || true)"
  echo "::error::Cloudflare rejected the deploy credentials (HTTP ${HTTP_CODE}, error code ${first_code:-unknown}) in ${AUTH_MODE} mode."
  case "${first_code}" in
    9103) echo "Code 9103: X-Auth-Key / X-Auth-Email do not match any account. Re-copy the Global API Key and use the exact Cloudflare login email — or switch to CLOUDFLARE_API_TOKEN." ;;
    10000) echo "Code 10000: authentication failed. The secret values are wrong or the wrong auth shape — not a D1 SQL / migrate-d1.ts bug." ;;
    9109|6003|6111) echo "Code ${first_code}: token/header is invalid or malformed. Re-create it and re-paste without extra characters." ;;
    *) echo "Authentication failed. The secret values are wrong or the wrong auth shape — not a D1 SQL / migrate-d1.ts bug." ;;
  esac
  print_fix_help
  printf '%s\n' "${BODY}" | jq -c '{success, errors}' 2>/dev/null || printf '%s\n' "${BODY}"
  exit 1
}

AUTH_MODE=""
ACCOUNT_NAME=""

if [[ -n "${TOKEN}" ]]; then
  {
    echo "CLOUDFLARE_API_TOKEN<<EOF_CF_TOKEN"
    printf '%s\n' "${TOKEN}"
    echo "EOF_CF_TOKEN"
    # Clear the legacy pair so a prior job export cannot make Wrangler prefer
    # a broken Global API Key over this token.
    echo "CLOUDFLARE_API_KEY="
    echo "CLOUDFLARE_EMAIL="
  } >> "${GITHUB_ENV}"
  AUTH_MODE="api_token"
  echo "Cloudflare auth mode: ${AUTH_MODE}"

  # Token verify endpoints need no extra permission, unlike GET /accounts/{id}.
  cf_get "${API_BASE}/accounts/${ACCOUNT_ID}/tokens/verify" -H "Authorization: Bearer ${TOKEN}"
  if ! { [[ "${HTTP_CODE}" == "200" ]] && body_ok; }; then
    cf_get "${API_BASE}/user/tokens/verify" -H "Authorization: Bearer ${TOKEN}"
  fi
  if ! { [[ "${HTTP_CODE}" == "200" ]] && body_ok; }; then
    fail_auth
  fi

  status="$(printf '%s' "${BODY}" | jq -r '.result.status // empty' 2>/dev/null || true)"
  if [[ -n "${status}" && "${status}" != "active" ]]; then
    echo "::error::Cloudflare API token status is '${status}' (expected 'active'). Re-create the token."
    exit 1
  fi

  # Best-effort name lookup; a token without Account Settings Read may get 403 here.
  cf_get "${API_BASE}/accounts/${ACCOUNT_ID}" -H "Authorization: Bearer ${TOKEN}"
  if [[ "${HTTP_CODE}" == "200" ]] && body_ok; then
    ACCOUNT_NAME="$(printf '%s' "${BODY}" | jq -r '.result.name // empty' 2>/dev/null || true)"
  else
    echo "::notice::Token is valid but cannot read account details (needs Account Settings Read); continuing."
  fi

elif [[ -n "${API_KEY}" && -n "${EMAIL}" ]]; then
  AUTH_MODE="global_api_key"
  echo "Cloudflare auth mode: ${AUTH_MODE}"

  # Global API Keys from My Profile → API Tokens are 37 hex characters. An
  # API Token pasted into CLOUDFLARE_API_KEY is sent as X-Auth-Key and Cloudflare
  # rejects it, so fail now with a precise message.
  if [[ ! "${API_KEY}" =~ ^[0-9a-fA-F]{37}$ ]]; then
    echo "::error::CLOUDFLARE_API_KEY is ${#API_KEY} characters and not 37 hex. It is not a Global API Key. If it is an API Token, store it as CLOUDFLARE_API_TOKEN and leave CLOUDFLARE_API_KEY / CLOUDFLARE_EMAIL empty."
    print_fix_help
    exit 1
  fi
  if [[ ! "${EMAIL}" =~ ^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$ ]]; then
    echo "::error::CLOUDFLARE_EMAIL does not look like an email address."
    exit 1
  fi

  {
    echo "CLOUDFLARE_API_KEY<<EOF_CF_KEY"
    printf '%s\n' "${API_KEY}"
    echo "EOF_CF_KEY"
    echo "CLOUDFLARE_EMAIL<<EOF_CF_EMAIL"
    printf '%s\n' "${EMAIL}"
    echo "EOF_CF_EMAIL"
  } >> "${GITHUB_ENV}"

  cf_get "${API_BASE}/accounts/${ACCOUNT_ID}" \
    -H "X-Auth-Email: ${EMAIL}" -H "X-Auth-Key: ${API_KEY}"
  if ! { [[ "${HTTP_CODE}" == "200" ]] && body_ok; }; then
    fail_auth
  fi
  ACCOUNT_NAME="$(printf '%s' "${BODY}" | jq -r '.result.name // empty' 2>/dev/null || true)"

else
  echo "::error::Cloudflare auth is not configured for this deploy (CLOUDFLARE_API_TOKEN is empty and the API key/email pair is incomplete)."
  echo "Set repository secrets (Settings → Secrets and variables → Actions):"
  echo "  Preferred: CLOUDFLARE_API_TOKEN + CLOUDFLARE_ACCOUNT_ID"
  echo "  Legacy:    CLOUDFLARE_API_KEY + CLOUDFLARE_EMAIL + CLOUDFLARE_ACCOUNT_ID"
  exit 1
fi

if [[ -n "${ACCOUNT_NAME}" ]]; then
  echo "Cloudflare credentials accepted for account ${ACCOUNT_ID} (${ACCOUNT_NAME})."
else
  echo "Cloudflare credentials accepted for account ${ACCOUNT_ID}."
fi