#!/usr/bin/env bash
# Agree2Met Ubuntu 24.04 Host Hardening Script (12E.3)
# Idempotent and ShellCheck-clean. Run as root on the target VM before deploying containers.
# Controls applied:
#   1. Non-root deploy user with SSH authorized_keys and docker group membership
#   2. SSH key-only authentication (disables password auth & interactive login)
#   3. UFW firewall (default deny incoming; allow only 22/tcp, 80/tcp, 443/tcp)
#   4. fail2ban SSH brute-force protection
#   5. unattended-upgrades automatic OS security patches
#   6. Docker daemon JSON log rotation (20m x 5 files) & live-restore
#   7. NTP time synchronization (systemd-timesyncd)
#   8. Swapfile provisioning (2G default) & low swappiness
#   9. Weekly Docker unused-image prune systemd timer

set -euo pipefail

DEPLOY_USER="${DEPLOY_USER:-deploy}"
SSH_PORT="${SSH_PORT:-22}"
DEPLOY_SSH_PUBKEY_FILE="${DEPLOY_SSH_PUBKEY_FILE:-}"
SWAP_SIZE="${SWAP_SIZE:-2G}"
APP_BASE_DIR="${APP_BASE_DIR:-/opt/agree2met}"

if [[ "$(id -u)" -ne 0 ]]; then
  echo "ERROR: Run ops/hardening/harden-ubuntu.sh as root (sudo)." >&2
  exit 1
fi

echo "=== [1/9] Non-root deploy user (${DEPLOY_USER}) ==="
if ! id -u "${DEPLOY_USER}" >/dev/null 2>&1; then
  useradd --create-home --shell /bin/bash "${DEPLOY_USER}"
fi
if getent group docker >/dev/null 2>&1; then
  usermod -aG docker "${DEPLOY_USER}"
fi

DEPLOY_HOME="$(getent passwd "${DEPLOY_USER}" | cut -d: -f6)"
install -d -m 700 -o "${DEPLOY_USER}" -g "${DEPLOY_USER}" "${DEPLOY_HOME}/.ssh"
if [[ -n "${DEPLOY_SSH_PUBKEY_FILE}" && -f "${DEPLOY_SSH_PUBKEY_FILE}" ]]; then
  touch "${DEPLOY_HOME}/.ssh/authorized_keys"
  while IFS= read -r pubkey; do
    [[ -z "${pubkey}" ]] && continue
    if ! grep -qxF "${pubkey}" "${DEPLOY_HOME}/.ssh/authorized_keys"; then
      printf '%s\n' "${pubkey}" >> "${DEPLOY_HOME}/.ssh/authorized_keys"
    fi
  done < "${DEPLOY_SSH_PUBKEY_FILE}"
fi
if [[ -f "${DEPLOY_HOME}/.ssh/authorized_keys" ]]; then
  chown "${DEPLOY_USER}:${DEPLOY_USER}" "${DEPLOY_HOME}/.ssh/authorized_keys"
  chmod 600 "${DEPLOY_HOME}/.ssh/authorized_keys"
fi

install -d -m 755 -o "${DEPLOY_USER}" -g "${DEPLOY_USER}" "${APP_BASE_DIR}" "${APP_BASE_DIR}/app"
install -d -m 755 -o "${DEPLOY_USER}" -g "${DEPLOY_USER}" /var/lib/agree2met

echo "=== [2/9] SSH key-only hardening ==="
if [[ ! -s "${DEPLOY_HOME}/.ssh/authorized_keys" ]]; then
  echo "WARNING: ${DEPLOY_HOME}/.ssh/authorized_keys is empty; ensure valid SSH keys exist before logging out!" >&2
fi

mkdir -p /etc/ssh/sshd_config.d
cat <<EOF >/etc/ssh/sshd_config.d/99-agree2met-hardening.conf
Port ${SSH_PORT}
PermitRootLogin prohibit-password
PasswordAuthentication no
KbdInteractiveAuthentication no
ChallengeResponseAuthentication no
PubkeyAuthentication yes
X11Forwarding no
MaxAuthTries 4
AllowTcpForwarding no
ClientAliveInterval 300
ClientAliveCountMax 2
EOF
chmod 644 /etc/ssh/sshd_config.d/99-agree2met-hardening.conf
sshd -t
systemctl reload ssh || systemctl reload sshd || true

echo "=== [3/9] Installing security packages & UFW firewall (22/80/443 only) ==="
export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y ufw fail2ban unattended-upgrades apt-listchanges restic util-linux

ufw default deny incoming
ufw default allow outgoing
ufw allow "${SSH_PORT}/tcp" comment 'SSH'
ufw allow 80/tcp comment 'HTTP ACME and HTTPS redirect'
ufw allow 443/tcp comment 'HTTPS Caddy edge'
ufw --force enable
ufw status verbose

echo "=== [4/9] fail2ban SSH protection ==="
cat <<EOF >/etc/fail2ban/jail.d/sshd-agree2met.conf
[sshd]
enabled = true
port = ${SSH_PORT}
maxretry = 5
findtime = 10m
bantime = 1h
EOF
systemctl enable --now fail2ban

echo "=== [5/9] Automatic security updates (unattended-upgrades) ==="
cat <<'EOF' >/etc/apt/apt.conf.d/20auto-upgrades
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Download-Upgradeable-Packages "1";
APT::Periodic::AutocleanInterval "7";
APT::Periodic::Unattended-Upgrade "1";
EOF

cat <<'EOF' >/etc/apt/apt.conf.d/51agree2met-unattended
Unattended-Upgrade::Remove-Unused-Kernel-Packages "true";
Unattended-Upgrade::Remove-Unused-Dependencies "true";
Unattended-Upgrade::Automatic-Reboot "false";
EOF
systemctl enable --now unattended-upgrades

echo "=== [6/9] Docker daemon log rotation limits ==="
mkdir -p /etc/docker
DESIRED_DAEMON_JSON="$(cat <<'EOF'
{
  "log-driver": "json-file",
  "log-opts": {
    "max-size": "20m",
    "max-file": "5"
  },
  "live-restore": true
}
EOF
)"
CURRENT_DAEMON_JSON="$(cat /etc/docker/daemon.json 2>/dev/null || true)"
if [[ "${CURRENT_DAEMON_JSON}" != "${DESIRED_DAEMON_JSON}" ]]; then
  printf '%s\n' "${DESIRED_DAEMON_JSON}" > /etc/docker/daemon.json
  chmod 644 /etc/docker/daemon.json
  if systemctl is-active --quiet docker; then
    systemctl restart docker
  fi
fi

echo "=== [7/9] NTP time synchronization ==="
timedatectl set-ntp true || true
systemctl enable --now systemd-timesyncd || true

echo "=== [8/9] Swap (${SWAP_SIZE}) & vm.swappiness=10 ==="
if [[ ! -f /swapfile ]]; then
  fallocate -l "${SWAP_SIZE}" /swapfile
  chmod 600 /swapfile
  mkswap /swapfile
fi
if ! grep -q '/swapfile' < <(swapon --show); then
  swapon /swapfile
fi
if ! grep -q '^/swapfile ' /etc/fstab; then
  printf '/swapfile none swap sw 0 0\n' >> /etc/fstab
fi
printf 'vm.swappiness=10\n' > /etc/sysctl.d/99-agree2met.conf
sysctl --system >/dev/null

echo "=== [9/9] Weekly Docker image prune timer ==="
if [[ -d "${APP_BASE_DIR}/app/ops/systemd" ]]; then
  cp "${APP_BASE_DIR}/app/ops/systemd/agree2met-docker-prune.service" /etc/systemd/system/
  cp "${APP_BASE_DIR}/app/ops/systemd/agree2met-docker-prune.timer" /etc/systemd/system/
  systemctl daemon-reload
  systemctl enable --now agree2met-docker-prune.timer
else
  echo "INFO: ${APP_BASE_DIR}/app/ops/systemd not cloned yet; re-run or copy timer units after clone."
fi

echo "=== Agree2Met Ubuntu host hardening COMPLETE ==="
