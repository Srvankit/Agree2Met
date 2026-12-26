#!/usr/bin/env bash
# Agree2Met deterministic production/staging deployment script with automatic rollback.
# Runs via SSH on the host (called by .github/workflows/deploy.yml or directly by an operator).
# Enforces strict 40-char commit SHA image tags (never deploys :latest), locks concurrently via flock,
# runs preflight + forward-only Prisma migrate deploy, gates on /health/ready + smoke tests, and
# rolls back automatically to the previous release if readiness or smoke verification fails.

set -euo pipefail

DEPLOY_ENV="production"
IMAGE_SHA=""
APP_DIR="/opt/agree2met/app"
STATE_DIR="/var/lib/agree2met"
LOCK_FILE="/var/lock/agree2met-deploy.lock"
READY_TIMEOUT_SEC="${DEPLOY_READY_TIMEOUT_SEC:-120}"
GHCR_OWNER="${GHCR_OWNER:-}"
ROLLBACK_ATTEMPTED="false"
PREV_SHA=""
PROJECT_NAME=""
ENV_FILE=""
declare -a COMPOSE_ARGS=()

usage() {
  cat <<'USAGE'
Usage: ops/deploy.sh --sha <40-hex-commit-sha> [--env staging|production] [--app-dir <path>]
USAGE
}

while [[ "$#" -gt 0 ]]; do
  case "$1" in
    --env)
      DEPLOY_ENV="${2:-}"
      shift 2
      ;;
    --sha)
      IMAGE_SHA="${2:-}"
      shift 2
      ;;
    --app-dir)
      APP_DIR="${2:-}"
      shift 2
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "ERROR: Unknown argument: $1" >&2
      usage >&2
      exit 2
      ;;
  esac
done

if [[ "${DEPLOY_ENV}" != "production" && "${DEPLOY_ENV}" != "staging" ]]; then
  echo "ERROR: --env must be 'production' or 'staging' (got '${DEPLOY_ENV}')." >&2
  exit 2
fi

if [[ ! "${IMAGE_SHA}" =~ ^[0-9a-f]{40}$ ]]; then
  echo "ERROR: --sha must be an exact 40-character lowercase hex commit SHA (got '${IMAGE_SHA}'). Never deploy 'latest'." >&2
  exit 2
fi

if [[ -z "${GHCR_OWNER}" ]]; then
  echo "ERROR: GHCR_OWNER environment variable is required." >&2
  exit 1
fi

mkdir -p "$(dirname "${LOCK_FILE}")" "${STATE_DIR}"
exec 9>"${LOCK_FILE}"
if ! flock -n 9; then
  echo "ERROR: Another deployment holds ${LOCK_FILE}. Refusing concurrent deploy." >&2
  exit 1
fi

cd "${APP_DIR}"

if [[ "${DEPLOY_ENV}" == "staging" ]]; then
  ENV_FILE="${APP_DIR}/.env.staging"
  PROJECT_NAME="agree2met-staging"
  COMPOSE_ARGS=(
    -p "${PROJECT_NAME}"
    -f docker-compose.prod.yml
    -f docker-compose.staging.yml
    --env-file "${ENV_FILE}"
  )
else
  ENV_FILE="${APP_DIR}/.env.production"
  PROJECT_NAME="agree2met-prod"
  COMPOSE_ARGS=(
    -p "${PROJECT_NAME}"
    -f docker-compose.prod.yml
    --env-file "${ENV_FILE}"
  )
fi

if [[ ! -f "${ENV_FILE}" ]]; then
  echo "ERROR: Required env file not found: ${ENV_FILE}" >&2
  exit 1
fi

read_env_var() {
  local key="$1"
  local file="$2"
  local line
  line="$(grep -E "^${key}=" "${file}" | tail -n 1 || true)"
  line="${line#"${key}="}"
  line="${line%\"}"
  line="${line#\"}"
  line="${line%\'}"
  line="${line#\'}"
  printf '%s' "${line}"
}

if [[ "${DEPLOY_ENV}" == "staging" ]]; then
  APP_DOMAIN="$(read_env_var STAGING_APP_DOMAIN "${ENV_FILE}")"
  API_DOMAIN="$(read_env_var STAGING_API_DOMAIN "${ENV_FILE}")"
  LOCAL_OPS_TOKEN="${OPS_TOKEN:-$(read_env_var STAGING_OPS_TOKEN "${ENV_FILE}")}"
else
  APP_DOMAIN="$(read_env_var APP_DOMAIN "${ENV_FILE}")"
  API_DOMAIN="$(read_env_var API_DOMAIN "${ENV_FILE}")"
  LOCAL_OPS_TOKEN="${OPS_TOKEN:-$(read_env_var OPS_TOKEN "${ENV_FILE}")}"
fi

if [[ -z "${APP_DOMAIN}" || -z "${API_DOMAIN}" ]]; then
  echo "ERROR: APP_DOMAIN and API_DOMAIN must be set in ${ENV_FILE}." >&2
  exit 1
fi

CURRENT_STATE_FILE="${STATE_DIR}/current-${DEPLOY_ENV}.sha"
HISTORY_LOG_FILE="${STATE_DIR}/deploy-history-${DEPLOY_ENV}.jsonl"

if [[ -f "${CURRENT_STATE_FILE}" ]]; then
  PREV_SHA="$(tr -d '[:space:]' < "${CURRENT_STATE_FILE}")"
fi

set_images_for_sha() {
  local target_sha="$1"
  local owner_lc
  owner_lc="$(printf '%s' "${GHCR_OWNER}" | tr '[:upper:]' '[:lower:]')"
  export AGREE2MET_API_IMAGE="ghcr.io/${owner_lc}/agree2met-api:${target_sha}"
  export AGREE2MET_WORKER_IMAGE="ghcr.io/${owner_lc}/agree2met-worker:${target_sha}"
  export AGREE2MET_CLIENT_IMAGE="ghcr.io/${owner_lc}/agree2met-client:${target_sha}"
}

record_history() {
  local sha="$1"
  local status="$2"
  local msg="$3"
  local ts
  ts="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  printf '{"timestamp":"%s","env":"%s","sha":"%s","previousSha":"%s","status":"%s","message":"%s"}\n' \
    "${ts}" "${DEPLOY_ENV}" "${sha}" "${PREV_SHA}" "${status}" "${msg//\"/\'}" >> "${HISTORY_LOG_FILE}"
}

wait_for_ready() {
  local deadline=$(( $(date +%s) + READY_TIMEOUT_SEC ))
  local public_code
  local ops_code

  while [[ "$(date +%s)" -lt "${deadline}" ]]; do
    public_code="$(curl -s -o /dev/null -w '%{http_code}' "https://${API_DOMAIN}/health/ready" || echo "000")"
    if [[ "${public_code}" == "200" ]]; then
      if [[ -n "${LOCAL_OPS_TOKEN}" ]]; then
        local ops_body
        ops_body="$(mktemp /tmp/a2m-ops-ready.XXXXXX)"
        ops_code="$(curl -s -o "${ops_body}" -w '%{http_code}' \
          -H "Authorization: Bearer ${LOCAL_OPS_TOKEN}" \
          "https://${API_DOMAIN}/health/ready" || echo "000")"
        if [[ "${ops_code}" == "200" ]] && grep -q '"database":true' "${ops_body}" && grep -q '"redis":true' "${ops_body}"; then
          rm -f "${ops_body}"
          return 0
        fi
        rm -f "${ops_body}"
      else
        return 0
      fi
    fi
    sleep 3
  done
  return 1
}

run_smoke_tests() {
  local login_status
  local hdr_file="/tmp/a2m-smoke-headers.$$"
  local cookie_jar="/tmp/a2m-smoke-cookies.$$"
  trap 'rm -f "${hdr_file}" "${cookie_jar}"' RETURN

  # 1. Login page reachable over HTTPS
  login_status="$(curl -fsS -o /dev/null -w '%{http_code}' "https://${APP_DOMAIN}/login")"
  if [[ "${login_status}" != "200" ]]; then
    echo "SMOKE FAILED: GET https://${APP_DOMAIN}/login returned HTTP ${login_status}" >&2
    return 1
  fi

  # 2. API version header check on /health/ready
  curl -fsS -D "${hdr_file}" -o /dev/null "https://${API_DOMAIN}/health/ready"
  if ! grep -qi '^x-api-version:' "${hdr_file}"; then
    echo "SMOKE FAILED: Missing X-API-Version response header on https://${API_DOMAIN}/health/ready" >&2
    return 1
  fi

  # 3. Initial owner authenticated API round-trip (POST /login -> GET /auth/me)
  if [[ -n "${SMOKE_OWNER_EMAIL:-}" && -n "${SMOKE_OWNER_PASSWORD:-}" ]]; then
    local esc_email="${SMOKE_OWNER_EMAIL//\\/\\\\}"
    esc_email="${esc_email//\"/\\\"}"
    local esc_pass="${SMOKE_OWNER_PASSWORD//\\/\\\\}"
    esc_pass="${esc_pass//\"/\\\"}"
    local login_code
    login_code="$(curl -s -c "${cookie_jar}" -o /dev/null -w '%{http_code}' \
      -H 'Content-Type: application/json' \
      -H 'X-Requested-With: XMLHttpRequest' \
      -d "{\"email\":\"${esc_email}\",\"password\":\"${esc_pass}\"}" \
      "https://${API_DOMAIN}/api/v1/auth/login")"
    if [[ "${login_code}" != "200" ]]; then
      echo "SMOKE FAILED: POST /api/v1/auth/login returned HTTP ${login_code}" >&2
      return 1
    fi

    local me_code
    me_code="$(curl -s -b "${cookie_jar}" -o /dev/null -w '%{http_code}' \
      "https://${API_DOMAIN}/api/v1/auth/me")"
    if [[ "${me_code}" != "200" ]]; then
      echo "SMOKE FAILED: GET /api/v1/auth/me returned HTTP ${me_code}" >&2
      return 1
    fi
  fi
  return 0
}

rollback() {
  if [[ "${ROLLBACK_ATTEMPTED}" == "true" ]]; then
    return 1
  fi
  ROLLBACK_ATTEMPTED="true"

  if [[ -z "${PREV_SHA}" || ! "${PREV_SHA}" =~ ^[0-9a-f]{40}$ ]]; then
    echo "ERROR: Deployment failed and no valid previous SHA (${PREV_SHA:-none}) is recorded for rollback." >&2
    record_history "${IMAGE_SHA}" "failed_no_rollback" "Readiness or smoke failed; no previous release available"
    return 1
  fi

  echo "ROLLBACK TRIGGERED: Reverting ${DEPLOY_ENV} containers to previous SHA ${PREV_SHA} (note: forward-only Prisma migrations are NOT automatically reversed; use forward-fix or ops/restore.sh if schema is incompatible)..." >&2
  set_images_for_sha "${PREV_SHA}"
  docker compose "${COMPOSE_ARGS[@]}" up -d --no-build --remove-orphans api pdf-worker email-worker cron-worker client caddy
  if wait_for_ready; then
    record_history "${IMAGE_SHA}" "rolled_back" "Failed readiness/smoke; automatically restored ${PREV_SHA}"
    echo "ROLLBACK SUCCEEDED: ${DEPLOY_ENV} restored to ${PREV_SHA}." >&2
  else
    record_history "${IMAGE_SHA}" "rollback_unhealthy" "Automatic rollback to ${PREV_SHA} did not become ready within ${READY_TIMEOUT_SEC}s"
    echo "CRITICAL: Automatic rollback to ${PREV_SHA} failed readiness check." >&2
  fi
  return 1
}

if [[ -n "${GHCR_TOKEN:-}" && -n "${GHCR_USER:-}" ]]; then
  printf '%s' "${GHCR_TOKEN}" | docker login ghcr.io -u "${GHCR_USER}" --password-stdin
fi

echo "=== Deploying Agree2Met (${DEPLOY_ENV}) SHA=${IMAGE_SHA} ==="
set_images_for_sha "${IMAGE_SHA}"

# Pull immutable SHA-tagged images first
docker pull "${AGREE2MET_API_IMAGE}"
docker pull "${AGREE2MET_WORKER_IMAGE}"
docker pull "${AGREE2MET_CLIENT_IMAGE}"

# Ensure stateful backing services are healthy before migration
docker compose "${COMPOSE_ARGS[@]}" up -d --no-build postgres redis

# Validate production configuration before applying migrations or restarting traffic
docker compose "${COMPOSE_ARGS[@]}" run --rm --no-deps --entrypoint node api dist/ops/preflight.js

# Forward-only schema migrations (expand/contract compatible; NEVER migrate dev or seed)
docker compose "${COMPOSE_ARGS[@]}" run --rm migrate

# Restart application services cleanly using exact SHA images
if ! docker compose "${COMPOSE_ARGS[@]}" up -d --no-build --remove-orphans api pdf-worker email-worker cron-worker client caddy; then
  rollback
  exit 1
fi

if ! wait_for_ready; then
  echo "ERROR: New release ${IMAGE_SHA} failed /health/ready gate within ${READY_TIMEOUT_SEC}s." >&2
  rollback
  exit 1
fi

if ! run_smoke_tests; then
  echo "ERROR: Post-deploy smoke verification failed for ${IMAGE_SHA}." >&2
  rollback
  exit 1
fi

printf '%s\n' "${IMAGE_SHA}" > "${CURRENT_STATE_FILE}"
{
  printf 'AGREE2MET_API_IMAGE=%s\n' "${AGREE2MET_API_IMAGE}"
  printf 'AGREE2MET_WORKER_IMAGE=%s\n' "${AGREE2MET_WORKER_IMAGE}"
  printf 'AGREE2MET_CLIENT_IMAGE=%s\n' "${AGREE2MET_CLIENT_IMAGE}"
} > "${STATE_DIR}/current-${DEPLOY_ENV}.env"
chmod 600 "${STATE_DIR}/current-${DEPLOY_ENV}.env"
record_history "${IMAGE_SHA}" "deployed" "Healthy readiness and post-deploy smoke passed"
echo "=== Deployment SUCCEEDED: ${DEPLOY_ENV} is now serving ${IMAGE_SHA} ==="
