#!/usr/bin/env bash
# Agree2Met encrypted backup restore script (12D.1).
# Restores a Restic snapshot (`postgres.dump` + `storage-manifest.json` + mirrored objects)
# into a target PostgreSQL database and S3/R2 bucket cleanly.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ENV_FILE=""
SNAPSHOT_ID="latest"
AUTO_YES="false"
TARGET_DB=""
STAGE_DIR=""

usage() {
  cat <<'USAGE'
Usage: ops/restore.sh [--env-file <path>] [--snapshot <latest|id>] [--target-db <dbname>] --yes
USAGE
}

while [[ "$#" -gt 0 ]]; do
  case "$1" in
    --env-file)
      ENV_FILE="${2:-}"
      shift 2
      ;;
    --snapshot)
      SNAPSHOT_ID="${2:-}"
      shift 2
      ;;
    --target-db)
      TARGET_DB="${2:-}"
      shift 2
      ;;
    --yes)
      AUTO_YES="true"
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

if [[ "${AUTO_YES}" != "true" ]]; then
  echo "ERROR: Refusing destructive database/bucket restore without explicit --yes confirmation." >&2
  exit 2
fi

if [[ -n "${ENV_FILE}" ]]; then
  if [[ ! -f "${ENV_FILE}" ]]; then
    echo "ERROR: Restore env file not found: ${ENV_FILE}" >&2
    exit 1
  fi
  set -a
  # shellcheck source=/dev/null
  source "${ENV_FILE}"
  set +a
fi

if [[ -z "${RESTIC_REPOSITORY:-}" ]]; then
  echo "ERROR: RESTIC_REPOSITORY must be set." >&2
  exit 1
fi
if [[ -z "${RESTIC_PASSWORD_FILE:-}" && -z "${RESTIC_PASSWORD:-}" ]]; then
  echo "ERROR: Either RESTIC_PASSWORD_FILE or RESTIC_PASSWORD must be set." >&2
  exit 1
fi

cleanup() {
  if [[ -n "${STAGE_DIR}" && -d "${STAGE_DIR}" ]]; then
    rm -rf "${STAGE_DIR}"
  fi
}
trap cleanup EXIT

STAGE_DIR="$(mktemp -d /tmp/agree2met-restore-stage.XXXXXX)"
chmod 700 "${STAGE_DIR}"

echo "=== Restoring encrypted Restic snapshot '${SNAPSHOT_ID}' ==="
restic restore "${SNAPSHOT_ID}" --target "${STAGE_DIR}"

DUMP_FILE="$(find "${STAGE_DIR}" -maxdepth 5 -type f -name 'postgres.dump' | head -n 1 || true)"
MANIFEST_FILE="$(find "${STAGE_DIR}" -maxdepth 5 -type f -name 'storage-manifest.json' | head -n 1 || true)"

if [[ -z "${DUMP_FILE}" || ! -s "${DUMP_FILE}" ]]; then
  echo "ERROR: Restored snapshot did not contain non-empty postgres.dump." >&2
  exit 1
fi
if [[ -z "${MANIFEST_FILE}" || ! -f "${MANIFEST_FILE}" ]]; then
  echo "ERROR: Restored snapshot did not contain storage-manifest.json." >&2
  exit 1
fi

STORAGE_STAGE_DIR="$(dirname "${MANIFEST_FILE}")"
DB_NAME="${TARGET_DB:-${PGDATABASE:-agree2met_db}}"

if [[ -n "${PG_CONTAINER:-}" ]]; then
  docker cp "${DUMP_FILE}" "${PG_CONTAINER}:/tmp/agree2met-restore.dump"
  restore_rc=0
  docker exec "${PG_CONTAINER}" pg_restore \
    -U "${PGUSER:-agree2met}" \
    -d "${DB_NAME}" \
    --clean --if-exists --no-owner --no-privileges \
    /tmp/agree2met-restore.dump || restore_rc=$?
  docker exec "${PG_CONTAINER}" rm -f /tmp/agree2met-restore.dump >/dev/null 2>&1 || true
  if [[ "${restore_rc}" -ne 0 ]]; then
    exit "${restore_rc}"
  fi
else
  pg_restore \
    --dbname="${DB_NAME}" \
    --clean --if-exists --no-owner --no-privileges \
    "${DUMP_FILE}"
fi

node "${SCRIPT_DIR}/backup-storage.mjs" --mode restore --from "${STORAGE_STAGE_DIR}"

echo "=== Agree2Met Restore SUCCEEDED (db=${DB_NAME}, snapshot=${SNAPSHOT_ID}) ==="
