#!/usr/bin/env bash
# Agree2Met infrastructure, TLS certificate, backup-age & BullMQ dead-letter monitor (12E.2).
# Checks:
#   1. Disk usage percentage on /
#   2. Memory usage percentage
#   3. Container restart counts & running state
#   4. Last good backup age (> 26h alert)
#   5. HTTPS certificate expiration (<= 14d alert)
#   6. BullMQ queue depth & failed dead-letter jobs (plain node inside api container)
# Alerts via webhook (ALERT_WEBHOOK_URL) and/or email (ALERT_EMAIL via sendmail).

set -euo pipefail

ENV_FILE=""
DISK_WARN_PCT="${DISK_WARN_PCT:-85}"
MEM_MAX_USED_PCT="${MEM_MAX_USED_PCT:-90}"
MAX_CONTAINER_RESTARTS="${MAX_CONTAINER_RESTARTS:-3}"
MAX_BACKUP_AGE_HOURS="${MAX_BACKUP_AGE_HOURS:-26}"
CERT_MIN_DAYS_LEFT="${CERT_MIN_DAYS_LEFT:-14}"
MAX_QUEUE_DEPTH="${MAX_QUEUE_DEPTH:-100}"
MAX_FAILED_JOBS="${MAX_FAILED_JOBS:-0}"
BACKUP_STATUS_FILE="${BACKUP_STATUS_FILE:-/var/lib/agree2met/last-backup-status.json}"
COMPOSE_PROJECT="${COMPOSE_PROJECT:-agree2met-prod}"
API_CONTAINER="${API_CONTAINER:-}"
APP_DOMAIN="${APP_DOMAIN:-}"
API_DOMAIN="${API_DOMAIN:-}"

usage() {
  cat <<'USAGE'
Usage: ops/monitor.sh [--env-file <path>]
USAGE
}

while [[ "$#" -gt 0 ]]; do
  case "$1" in
    --env-file)
      ENV_FILE="${2:-}"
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

if [[ -n "${ENV_FILE}" ]]; then
  if [[ ! -f "${ENV_FILE}" ]]; then
    echo "ERROR: Monitor env file not found: ${ENV_FILE}" >&2
    exit 1
  fi
  set -a
  # shellcheck source=/dev/null
  source "${ENV_FILE}"
  set +a
fi

ALERTS=()

add_alert() {
  ALERTS+=("$1")
  echo "[ALERT] $1" >&2
}

send_alerts() {
  local joined
  joined="$(printf '%s; ' "${ALERTS[@]}")"

  if [[ -n "${ALERT_WEBHOOK_URL:-}" ]]; then
    local payload
    payload="$(printf '{"service":"agree2met-monitor","severity":"WARNING","host":"%s","alerts":"%s","timestamp":"%s"}' \
      "$(hostname)" "${joined//\"/\'}" "$(date -u +%Y-%m-%dT%H:%M:%SZ)")"
    curl -fsS -m 10 -X POST -H 'Content-Type: application/json' -d "${payload}" "${ALERT_WEBHOOK_URL}" >/dev/null 2>&1 || true
  fi

  if [[ -n "${ALERT_EMAIL:-}" ]] && command -v sendmail >/dev/null 2>&1; then
    {
      printf 'To: %s\n' "${ALERT_EMAIL}"
      printf 'Subject: [Agree2Met ALERT] %d monitor check(s) triggered on %s\n' "${#ALERTS[@]}" "$(hostname)"
      printf 'Content-Type: text/plain; charset=utf-8\n\n'
      printf 'Host: %s\nTime: %s\n\nTriggered checks:\n' "$(hostname)" "$(date -u +%Y-%m-%dT%H:%M:%SZ)"
      printf ' - %s\n' "${ALERTS[@]}"
    } | sendmail -t >/dev/null 2>&1 || true
  fi
}

# 1. Disk usage (%)
DISK_USED_PCT="$(df -P / | awk 'NR==2 { gsub("%", "", $5); print $5 }')"
if [[ -n "${DISK_USED_PCT}" && "${DISK_USED_PCT}" -ge "${DISK_WARN_PCT}" ]]; then
  add_alert "Disk usage at ${DISK_USED_PCT}% (threshold ${DISK_WARN_PCT}%)"
fi

# 2. Memory usage (%) using MemAvailable from /proc/meminfo when present
if [[ -r /proc/meminfo ]]; then
  MEM_USED_PCT="$(awk '/MemTotal:/ { t=$2 } /MemAvailable:/ { a=$2 } END { if (t>0) printf "%d", ((t-a)*100)/t; else print 0 }' /proc/meminfo)"
  if [[ "${MEM_USED_PCT}" -ge "${MEM_MAX_USED_PCT}" ]]; then
    add_alert "Memory usage at ${MEM_USED_PCT}% (threshold ${MEM_MAX_USED_PCT}%)"
  fi
fi

# 3. Container status & restart counts
if command -v docker >/dev/null 2>&1; then
  mapfile -t CONTAINER_IDS < <(docker ps -a --filter "label=com.docker.compose.project=${COMPOSE_PROJECT}" -q || true)
  if [[ "${#CONTAINER_IDS[@]}" -eq 0 ]]; then
    add_alert "No containers found for compose project '${COMPOSE_PROJECT}'"
  else
    for cid in "${CONTAINER_IDS[@]}"; do
      cname="$(docker inspect --format '{{.Name}}' "${cid}" | sed 's#^/##')"
      cstatus="$(docker inspect --format '{{.State.Status}}' "${cid}")"
      crestarts="$(docker inspect --format '{{.RestartCount}}' "${cid}")"
      cservice="$(docker inspect --format '{{index .Config.Labels "com.docker.compose.service"}}' "${cid}")"
      if [[ "${cservice}" != "migrate" && "${cstatus}" != "running" ]]; then
        add_alert "Container ${cname} (${cservice}) is in state '${cstatus}'"
      fi
      if [[ "${crestarts}" -gt "${MAX_CONTAINER_RESTARTS}" ]]; then
        add_alert "Container ${cname} has high restart count: ${crestarts} (> ${MAX_CONTAINER_RESTARTS})"
      fi
    done
  fi
fi

# 4. Last good backup age (> 26h)
if [[ ! -f "${BACKUP_STATUS_FILE}" ]]; then
  add_alert "Backup status file missing at ${BACKUP_STATUS_FILE}"
else
  LAST_BACKUP_EPOCH="$(grep -oE '"lastSuccessEpoch":[0-9]+' "${BACKUP_STATUS_FILE}" | head -n 1 | cut -d: -f2 || echo "0")"
  NOW_EPOCH="$(date -u +%s)"
  MAX_AGE_SEC=$(( MAX_BACKUP_AGE_HOURS * 3600 ))
  BACKUP_AGE_SEC=$(( NOW_EPOCH - ${LAST_BACKUP_EPOCH:-0} ))
  if [[ -z "${LAST_BACKUP_EPOCH}" || "${LAST_BACKUP_EPOCH}" -le 0 || "${BACKUP_AGE_SEC}" -gt "${MAX_AGE_SEC}" ]]; then
    add_alert "Backup age is ${BACKUP_AGE_SEC}s (> ${MAX_BACKUP_AGE_HOURS}h threshold)"
  fi
fi

# 5. TLS Certificate expiration check
if command -v openssl >/dev/null 2>&1; then
  for domain in "${APP_DOMAIN}" "${API_DOMAIN}"; do
    if [[ -z "${domain}" ]]; then
      continue
    fi
    END_DATE="$(printf '' | openssl s_client -servername "${domain}" -connect "${domain}:443" 2>/dev/null | openssl x509 -noout -enddate 2>/dev/null | cut -d= -f2 || true)"
    if [[ -z "${END_DATE}" ]]; then
      add_alert "Could not inspect TLS certificate on ${domain}:443"
    else
      EXP_EPOCH="$(date -u -d "${END_DATE}" +%s 2>/dev/null || echo "0")"
      NOW_EPOCH="$(date -u +%s)"
      DAYS_LEFT=$(( (EXP_EPOCH - NOW_EPOCH) / 86400 ))
      if [[ "${DAYS_LEFT}" -le "${CERT_MIN_DAYS_LEFT}" ]]; then
        add_alert "TLS certificate for ${domain} expires in ${DAYS_LEFT} day(s) (threshold ${CERT_MIN_DAYS_LEFT}d)"
      fi
    fi
  done
fi

# 6. BullMQ queue depth & failed jobs via plain node inside running API container
if command -v docker >/dev/null 2>&1; then
  TARGET_API="${API_CONTAINER}"
  if [[ -z "${TARGET_API}" ]]; then
    TARGET_API="$(docker ps --filter "label=com.docker.compose.project=${COMPOSE_PROJECT}" --filter "label=com.docker.compose.service=api" -q | head -n 1 || true)"
  fi
  if [[ -n "${TARGET_API}" ]]; then
    COUNTS_JSON="$(docker exec "${TARGET_API}" node ops/requeue-failed-jobs.mjs --counts --json 2>/dev/null || echo "")"
    if [[ -z "${COUNTS_JSON}" ]]; then
      add_alert "Failed to query BullMQ queue counts from API container ${TARGET_API}"
    else
      QUEUE_LINE="$(docker exec -i "${TARGET_API}" node -e '
        const d = JSON.parse(require("node:fs").readFileSync(0, "utf8"));
        const t = d.totals || {};
        console.log(`${(t.waiting||0)+(t.active||0)+(t.delayed||0)} ${t.failed||0}`);
      ' <<< "${COUNTS_JSON}" || echo "0 0")"
      Q_DEPTH="${QUEUE_LINE%% *}"
      Q_FAILED="${QUEUE_LINE##* }"
      if [[ "${Q_DEPTH}" -gt "${MAX_QUEUE_DEPTH}" ]]; then
        add_alert "BullMQ active/waiting/delayed queue depth is ${Q_DEPTH} (> ${MAX_QUEUE_DEPTH})"
      fi
      if [[ "${Q_FAILED}" -gt "${MAX_FAILED_JOBS}" ]]; then
        add_alert "BullMQ dead-letter queue has ${Q_FAILED} failed job(s) (threshold ${MAX_FAILED_JOBS})"
      fi
    fi
  fi
fi

if [[ "${#ALERTS[@]}" -gt 0 ]]; then
  send_alerts
  exit 1
fi

echo "OK: disk=${DISK_USED_PCT:-n/a}%, mem=${MEM_USED_PCT:-n/a}%, containers/backups/certs/queues healthy."
