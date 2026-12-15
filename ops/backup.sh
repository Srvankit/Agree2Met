#!/usr/bin/env bash
# Agree2Met nightly encrypted backup script (12D.1).
# Creates a PostgreSQL custom-format dump (`pg_dump -Fc`) plus S3/R2 storage manifest
# (and optional object mirror), encrypts to a SEPARATE Restic repository/bucket, applies
# 7 daily / 4 weekly / 6 monthly retention, verifies repository integrity (`restic check`),
# records last-success timestamp, and alerts on failure or age > 26 hours.
#
# RPO/RTO note:
# - Nightly dumps alone provide an RPO of up to 24 hours and target RTO <= 30 minutes.
# - Reaching RPO <= 15 minutes requires continuous PostgreSQL WAL archiving (see docs/RUNBOOK.md).

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ENV_FILE=""
CHECK_AGE_ONLY="false"
MAX_BACKUP_AGE_HOURS="${MAX_BACKUP_AGE_HOURS:-26}"
LOCK_FILE="${BACKUP_LOCK_FILE:-/var/lock/agree2met-backup.lock}"
BACKUP_STATUS_FILE="${BACKUP_STATUS_FILE:-/var/lib/agree2met/last-backup-status.json}"
SYNC_STORAGE_OBJECTS="${SYNC_STORAGE_OBJECTS:-true}"
RESTIC_CHECK_READ_DATA="${RESTIC_CHECK_READ_DATA:-false}"
STAGE_DIR=""

usage() {
  cat <<'USAGE'
Usage: ops/backup.sh [--env-file <path>] [--check-age]
USAGE
}

while [[ "$#" -gt 0 ]]; do
  case "$1" in
    --env-file)
      ENV_FILE="${2:-}"
      shift 2
      ;;
    --check-age)
      CHECK_AGE_ONLY="true"
      shift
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

if [[ -n "${ENV_FILE}" ]]; then
  if [[ ! -f "${ENV_FILE}" ]]; then
    echo "ERROR: Backup env file not found: ${ENV_FILE}" >&2
    exit 1
  fi
  set -a
  # shellcheck source=/dev/null
  source "${ENV_FILE}"
  set +a
fi

send_alert() {
  local severity="$1"
  local summary="$2"
  local detail="$3"

  echo "[${severity}] ${summary}: ${detail}" >&2

  if [[ -n "${ALERT_WEBHOOK_URL:-}" ]]; then
    local payload
    payload="$(printf '{"service":"agree2met-backup","severity":"%s","summary":"%s","detail":"%s","timestamp":"%s"}' \
      "${severity//\"/\'}" "${summary//\"/\'}" "${detail//\"/\'}" "$(date -u +%Y-%m-%dT%H:%M:%SZ)")"
    curl -fsS -m 10 -X POST -H 'Content-Type: application/json' -d "${payload}" "${ALERT_WEBHOOK_URL}" >/dev/null 2>&1 || true
  fi

  if [[ -n "${ALERT_EMAIL:-}" ]] && command -v sendmail >/dev/null 2>&1; then
    {
      printf 'To: %s\n' "${ALERT_EMAIL}"
      printf 'Subject: [Agree2Met %s] %s\n' "${severity}" "${summary}"
      printf 'Content-Type: text/plain; charset=utf-8\n\n'
      printf '%s\nTime: %s\n' "${detail}" "$(date -u +%Y-%m-%dT%H:%M:%SZ)"
    } | sendmail -t >/dev/null 2>&1 || true
  fi
}

check_backup_age() {
  if [[ ! -f "${BACKUP_STATUS_FILE}" ]]; then
    send_alert "CRITICAL" "Agree2Met backup missing" "No recorded backup status file at ${BACKUP_STATUS_FILE}."
    return 1
  fi
  local last_epoch
  last_epoch="$(node -e "const d=JSON.parse(require('fs').readFileSync(process.argv[1],'utf8')); console.log(Number(d.lastSuccessEpoch||0));" "${BACKUP_STATUS_FILE}" 2>/dev/null || echo "0")"
  local now_epoch
  now_epoch="$(date -u +%s)"
  local max_age_sec=$(( MAX_BACKUP_AGE_HOURS * 3600 ))
  local age_sec=$(( now_epoch - last_epoch ))

  if [[ "${last_epoch}" -le 0 || "${age_sec}" -gt "${max_age_sec}" ]]; then
    send_alert "CRITICAL" "Agree2Met backup stale (>${MAX_BACKUP_AGE_HOURS}h)" \
      "Last successful backup age is ${age_sec}s (threshold ${max_age_sec}s)."
    return 1
  fi
  echo "OK: Last successful backup age is ${age_sec}s (<= ${max_age_sec}s)."
  return 0
}

if [[ "${CHECK_AGE_ONLY}" == "true" ]]; then
  check_backup_age
  exit $?
fi

mkdir -p "$(dirname "${LOCK_FILE}")" "$(dirname "${BACKUP_STATUS_FILE}")"
exec 8>"${LOCK_FILE}"
if ! flock -n 8; then
  echo "ERROR: Another backup process holds ${LOCK_FILE}." >&2
  exit 1
fi

cleanup() {
  local rc=$?
  if [[ -n "${STAGE_DIR}" && -d "${STAGE_DIR}" ]]; then
    rm -rf "${STAGE_DIR}"
  fi
  if [[ "${rc}" -ne 0 ]]; then
    send_alert "CRITICAL" "Agree2Met nightly backup failed" "backup.sh exited with code ${rc} on $(hostname)."
  fi
}
trap cleanup EXIT

for req in RESTIC_REPOSITORY PRIMARY_STORAGE_BUCKET; do
  if [[ -z "${!req:-}" ]]; then
    echo "ERROR: ${req} must be set for ops/backup.sh." >&2
    exit 1
  fi
done

if [[ -z "${RESTIC_PASSWORD_FILE:-}" && -z "${RESTIC_PASSWORD:-}" ]]; then
  echo "ERROR: Either RESTIC_PASSWORD_FILE or RESTIC_PASSWORD must be set." >&2
  exit 1
fi

# Enforce storing backups in a SEPARATE bucket or repository from primary uploads
if [[ "${RESTIC_REPOSITORY}" == *"/${PRIMARY_STORAGE_BUCKET}"* && "${RESTIC_REPOSITORY}" != *"/${PRIMARY_STORAGE_BUCKET}-"* ]]; then
  echo "ERROR: RESTIC_REPOSITORY ('${RESTIC_REPOSITORY}') must target a SEPARATE bucket/provider from PRIMARY_STORAGE_BUCKET ('${PRIMARY_STORAGE_BUCKET}')." >&2
  exit 1
fi

STAGE_DIR="$(mktemp -d /tmp/agree2met-backup-stage.XXXXXX)"
chmod 700 "${STAGE_DIR}"
mkdir -p "${STAGE_DIR}/storage"

# 1. PostgreSQL custom-format dump (-Fc)
DUMP_PATH="${STAGE_DIR}/postgres.dump"
if [[ -n "${PG_CONTAINER:-}" ]]; then
  docker exec "${PG_CONTAINER}" pg_dump \
    -U "${PGUSER:-agree2met}" \
    -Fc --no-owner --no-privileges \
    -d "${PGDATABASE:-agree2met_db}" > "${DUMP_PATH}"
else
  pg_dump -Fc --no-owner --no-privileges -f "${DUMP_PATH}"
fi

if [[ ! -s "${DUMP_PATH}" ]]; then
  echo "ERROR: PostgreSQL dump is empty at ${DUMP_PATH}." >&2
  exit 1
fi

# 2. Storage manifest (+ mirrored encrypted objects when SYNC_STORAGE_OBJECTS=true)
STORAGE_ARGS=(--mode manifest --out "${STAGE_DIR}/storage")
if [[ "${SYNC_STORAGE_OBJECTS}" == "true" ]]; then
  STORAGE_ARGS+=(--mirror)
fi
node "${SCRIPT_DIR}/backup-storage.mjs" "${STORAGE_ARGS[@]}"

# 3. Initialize or open encrypted Restic repository and back up staged artifacts
if ! restic snapshots >/dev/null 2>&1; then
  restic init
fi

restic backup \
  --tag nightly \
  --tag agree2met \
  "${DUMP_PATH}" \
  "${STAGE_DIR}/storage"

# 4. Enforce retention policy: 7 daily, 4 weekly, 6 monthly
restic forget \
  --prune \
  --keep-daily 7 \
  --keep-weekly 4 \
  --keep-monthly 6 \
  --tag nightly

# 5. Repository structural & cryptographic integrity verification
if [[ "${RESTIC_CHECK_READ_DATA}" == "true" ]]; then
  restic check --read-data
else
  restic check
fi

LATEST_SNAP_ID="$(restic snapshots --latest 1 --json | node -e "const s=JSON.parse(require('fs').readFileSync(0,'utf8')); console.log(s[0]?.short_id || s[0]?.id || 'unknown');")"
DUMP_BYTES="$(wc -c < "${DUMP_PATH}" | tr -d '[:space:]')"
OBJ_COUNT="$(node -e "const m=JSON.parse(require('fs').readFileSync(process.argv[1],'utf8')); console.log(Number(m.objectCount||0));" "${STAGE_DIR}/storage/storage-manifest.json")"
NOW_EPOCH="$(date -u +%s)"
NOW_ISO="$(date -u +%Y-%m-%dT%H:%M:%SZ)"

printf '{"lastSuccessEpoch":%s,"lastSuccessIso":"%s","snapshotId":"%s","dumpBytes":%s,"objectCount":%s}\n' \
  "${NOW_EPOCH}" "${NOW_ISO}" "${LATEST_SNAP_ID}" "${DUMP_BYTES}" "${OBJ_COUNT}" > "${BACKUP_STATUS_FILE}"
chmod 644 "${BACKUP_STATUS_FILE}"

echo "=== Agree2Met Backup SUCCEEDED (snapshot=${LATEST_SNAP_ID}, dumpBytes=${DUMP_BYTES}, objects=${OBJ_COUNT}) ==="
