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

trim() {
  # GitHub secret pastes often leave a trailing newline or spaces.
  printf '%s' "${1:-}" | tr -d '\r' | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//'
}

ACCOUNT_ID="$(trim "${CLOUDFLARE_ACCOUNT_ID:-}")"
TOKEN="$(trim "${CLOUDFLARE_API_TOKEN:-}")"
API_KEY="$(trim "${CLOUDFLARE_API_KEY:-}")"
EMAIL="$(trim "${CLOUDFLARE_EMAIL:-}")"

if [[ -z "${GITHUB_ENV:-}" ]]; then
  echo "::error::configure-cloudflare-auth.sh must run in GitHub Actions (GITHUB_ENV is unset)."
  exit 1
fi

if [[ -z "${ACCOUNT_ID}" ]]; then
  echo "::error::CLOUDFLARE_ACCOUNT_ID is missing. Set the GitHub Actions secret to the Cloudflare account that owns D1 database debate-ai-db (database_id fedaf7ca-66e8-4f8c-9650-53ef56aa5979 in apps/debate-web/wrangler.jsonc)."
  exit 1
fi

{
  echo "CLOUDFLARE_ACCOUNT_ID<<EOF_CF_ACCOUNT"
  printf '%s\n' "${ACCOUNT_ID}"
  echo "EOF_CF_ACCOUNT"
} >> "${GITHUB_ENV}"

AUTH_MODE=""
VERIFY_HEADERS=()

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
  VERIFY_HEADERS=(-H "Authorization: Bearer ${TOKEN}")
elif [[ -n "${API_KEY}" && -n "${EMAIL}" ]]; then
  # Global API Keys from My Profile → API Tokens are 37 hex characters. An
  # API Token pasted into CLOUDFLARE_API_KEY is sent as X-Auth-Key and Cloudflare
  # answers Authentication error [code: 10000].
  if [[ ! "${API_KEY}" =~ ^[0-9a-fA-F]{37}$ ]]; then
    echo "::warning::CLOUDFLARE_API_KEY does not look like a Global API Key (expected 37 hex characters). If this value is an API Token, store it as CLOUDFLARE_API_TOKEN instead and leave CLOUDFLARE_API_KEY / CLOUDFLARE_EMAIL empty."
  fi
  {
    echo "CLOUDFLARE_API_KEY<<EOF_CF_KEY"
    printf '%s\n' "${API_KEY}"
    echo "EOF_CF_KEY"
    echo "CLOUDFLARE_EMAIL<<EOF_CF_EMAIL"
    printf '%s\n' "${EMAIL}"
    echo "EOF_CF_EMAIL"
  } >> "${GITHUB_ENV}"
  AUTH_MODE="global_api_key"
  VERIFY_HEADERS=(-H "X-Auth-Email: ${EMAIL}" -H "X-Auth-Key: ${API_KEY}")
else
  echo "::error::Cloudflare auth is not configured for this deploy."
  echo "Set repository secrets (Settings → Secrets and variables → Actions):"
  echo "  Preferred: CLOUDFLARE_API_TOKEN + CLOUDFLARE_ACCOUNT_ID"
  echo "  Legacy:    CLOUDFLARE_API_KEY + CLOUDFLARE_EMAIL + CLOUDFLARE_ACCOUNT_ID"
  exit 1
fi

echo "Cloudflare auth mode: ${AUTH_MODE}"

# Fail fast with a clear message instead of wrangler's opaque D1 10000 later.
response="$(curl -sS -w '\n%{http_code}' \
  "https://api.cloudflare.com/client/v4/accounts/${ACCOUNT_ID}" \
  "${VERIFY_HEADERS[@]}")"
http_code="$(printf '%s\n' "${response}" | tail -n1)"
json="$(printf '%s\n' "${response}" | sed '$d')"

if [[ "${http_code}" != "200" ]] || ! printf '%s' "${json}" | jq -e '.success == true' >/dev/null 2>&1; then
  echo "::error::Cloudflare rejected the deploy credentials (HTTP ${http_code}). Authentication error [code: 10000] means the secret values are wrong or the wrong auth shape — not a D1 SQL / migrate-d1.ts bug."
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
  if command -v jq >/dev/null 2>&1; then
    printf '%s\n' "${json}" | jq -c '{success, errors}' 2>/dev/null || printf '%s\n' "${json}"
  else
    printf '%s\n' "${json}"
  fi
  exit 1
fi

account_name="$(printf '%s' "${json}" | jq -r '.result.name // empty' 2>/dev/null || true)"
if [[ -n "${account_name}" ]]; then
  echo "Cloudflare credentials accepted for account ${ACCOUNT_ID} (${account_name})."
else
  echo "Cloudflare credentials accepted for account ${ACCOUNT_ID}."
fi
