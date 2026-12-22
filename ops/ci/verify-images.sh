#!/usr/bin/env bash
set -euo pipefail

API_IMAGE="${API_IMAGE:-agree2met-api:phase12}"
WORKER_IMAGE="${WORKER_IMAGE:-agree2met-worker:phase12}"
CLIENT_IMAGE="${CLIENT_IMAGE:-agree2met-client:phase12}"

FORBIDDEN_REGEX='inspect-signing-state|set-ai-enabled|reset-notification-prefs|trigger-due-reminder|expire-agreement|tamper-agreement|setClock|resetClock|e2e-test-helper|prepare-test-env|setCustomScannerForTests|setProviderForTests|dev/test-email|host\.docker\.internal'

echo "=== In-Image Verification (non-root, read-only, no npm, test-code scan) ==="

for img in "${API_IMAGE}" "${WORKER_IMAGE}" "${CLIENT_IMAGE}"; do
  echo ""
  echo "--- Inspecting image: ${img} ---"

  configured_user="$(docker inspect --format '{{.Config.User}}' "${img}")"
  echo "Configured user: ${configured_user:-<empty>}"
  if [ "${configured_user}" != "node" ]; then
    echo "ERROR: ${img} must configure USER node (got '${configured_user}')"
    exit 1
  fi

  has_hc="$(docker inspect --format '{{if .Config.Healthcheck}}yes{{else}}no{{end}}' "${img}")"
  echo "Healthcheck defined: ${has_hc}"
  if [ "${has_hc}" != "yes" ]; then
    echo "ERROR: ${img} is missing a Docker HEALTHCHECK"
    exit 1
  fi

  docker run --rm \
    --read-only \
    --tmpfs /tmp:rw,noexec,nosuid,size=64m \
    --cap-drop ALL \
    --security-opt no-new-privileges:true \
    --entrypoint /bin/sh \
    "${img}" \
    -lc '
      set -eu
      uid=$(id -u)
      uname=$(whoami)
      echo "Runtime uid=${uid} user=${uname}"
      [ "${uid}" != "0" ]
      [ "${uname}" = "node" ]

      for bin in npm npx yarn corepack; do
        if command -v "${bin}" >/dev/null 2>&1; then
          echo "ERROR: unexpected package manager binary found: ${bin}"
          exit 1
        fi
      done
      echo "Confirmed zero npm/npx/yarn/corepack binaries"

      if touch /app/.write-probe 2>/dev/null; then
        echo "ERROR: /app was writable inside --read-only container"
        exit 1
      fi
      touch /tmp/.write-probe && rm -f /tmp/.write-probe
      echo "Confirmed --read-only rootfs enforces read-only /app and writable /tmp"

      if find /app -maxdepth 5 \( -iname "*test-support*" -o -iname "*dev.routes*" -o -iname "*e2e*" \) | grep -q .; then
        echo "ERROR: unexpected test-support/e2e artifact paths in /app:"
        find /app -maxdepth 5 \( -iname "*test-support*" -o -iname "*dev.routes*" -o -iname "*e2e*" \)
        exit 1
      fi

      scan_forbidden() {
        scope="$1"
        shift
        matches="$(grep -rnEo "$@" "'"${FORBIDDEN_REGEX}"'" /app || true)"
        if [ -n "${matches}" ]; then
          matched_ids="$(printf "%s\n" "${matches}" | sed "s/^[^:]*:[0-9]*://" | sort -u | tr "\n" "," | sed "s/,\$//")"
          matched_files="$(printf "%s\n" "${matches}" | cut -d: -f1 | sort -u | tr "\n" "," | sed "s/,\$//")"
          echo "ERROR: forbidden test-only identifier(s) [${matched_ids}] found ${scope} in file(s) [${matched_files}]:"
          printf "%s\n" "${matches}" | head -n 50
          exit 1
        fi
      }

      scan_forbidden "outside node_modules in /app" --exclude-dir=node_modules
      scan_forbidden "anywhere in /app"
      echo "Filesystem scan CLEAN (0 matches for test-only identifiers)"
    '
done

echo ""
echo "--- Verifying production-only client bundle inside ${CLIENT_IMAGE} (0 mock keys / 0 demo defaults) ---"
docker run --rm --read-only --tmpfs /tmp:rw,noexec,nosuid,size=16m --entrypoint node "${CLIENT_IMAGE}" -e '
  const fs = require("node:fs");
  const path = require("node:path");
  const bad = ["agree2met-demo-v4","agree2met-demo-v1","agree2met-demo-v2","agree2met-demo-v3","agree2met_mock_db","Studio Collective","Northstar Labs","VITE_USE_MOCK"];
  const demoRe = /(?:VITE_APP_MODE|appMode)["`:=\s]+["`]demo["`]/;
  const realRe = /["`]?VITE_APP_MODE["`]?\s*:\s*["`]real["`]/;
  let sawReal = false, count = 0;
  function walk(d){for(const e of fs.readdirSync(d,{withFileTypes:true})){const p=path.join(d,e.name);if(e.isDirectory())walk(p);else if(p.endsWith(".js")){count++;const t=fs.readFileSync(p,"utf8");for(const b of bad){if(t.includes(b))throw new Error(p+" has "+b);}if(demoRe.test(t))throw new Error(p+" has demo mode");if(realRe.test(t))sawReal=true;}}}
  walk("/app/client/dist");
  if(!count||!sawReal)throw new Error("Missing built dist or VITE_APP_MODE=real");
  console.log("OK: client image /app/client/dist verified ("+count+" JS files, VITE_APP_MODE=real, 0 mock keys)");
'

echo ""
echo "--- Verifying plain-node ops CLIs in ${API_IMAGE} (zero npm) ---"
docker run --rm --read-only --tmpfs /tmp:rw,noexec,nosuid,size=64m --network none --entrypoint /bin/sh "${API_IMAGE}" -lc '
  set -eu
  owner_help=$(node ops/create-initial-owner.mjs --help)
  printf "%s\n" "$owner_help" | grep -Fq "Usage: node ops/create-initial-owner.mjs"
  echo "OK: node ops/create-initial-owner.mjs --help"
  queue_help=$(node ops/requeue-failed-jobs.mjs --help)
  printf "%s\n" "$queue_help" | grep -Fq "Usage: node ops/requeue-failed-jobs.mjs"
  echo "OK: node ops/requeue-failed-jobs.mjs --help"
  prisma_out=$(node node_modules/prisma/build/index.js --version)
  prisma_ver=$(printf "%s\n" "$prisma_out" | head -n 1)
  test -n "$prisma_ver"
  echo "OK: node node_modules/prisma/build/index.js --version -> ${prisma_ver}"
  rc=0
  preflight_out=$(NODE_ENV=production node dist/ops/preflight.js 2>&1) || rc=$?
  test "$rc" -eq 1
  printf "%s\n" "$preflight_out" | grep -Fq "[FAIL] configuration: Invalid environment configuration"
  echo "${preflight_out}" | grep -q "Agree2Met Production Preflight Checklist" || {
    echo "ERROR: preflight output missing checklist banner"
    exit 1
  }
  echo "OK: preflight rejected missing configuration and rendered the checklist"
'

echo ""
echo "--- Verifying live --read-only healthcheck on ${CLIENT_IMAGE} ---"
cid="$(docker run -d \
  --read-only \
  --tmpfs /tmp:rw,noexec,nosuid,size=32m \
  --cap-drop ALL \
  --security-opt no-new-privileges:true \
  "${CLIENT_IMAGE}")"
cleanup_client() {
  docker rm -f "${cid}" >/dev/null 2>&1 || true
}
trap cleanup_client EXIT

status=""
for i in $(seq 1 30); do
  status="$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "${cid}")"
  if [ "${status}" = "healthy" ]; then
    break
  fi
  sleep 2
done
echo "Client container health status under --read-only: ${status}"
if [ "${status}" != "healthy" ]; then
  docker logs "${cid}" || true
  exit 1
fi
docker exec "${cid}" node -e "fetch('http://127.0.0.1:3000/healthz').then(async r => { const body = await r.text(); console.log('Client /healthz:', r.status, body); process.exit(r.ok ? 0 : 1); }).catch(e => { console.error(e); process.exit(1); })"

echo ""
echo "=== All In-Image Checks PASSED ==="
