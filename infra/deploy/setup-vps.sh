#!/usr/bin/env bash
#
# One-command VPS side of the GitHub Actions deploy (infra/README-deploy.md).
# Run on the VPS from a checkout of this repo:
#   sudo bash /opt/edulib/prod-source/infra/deploy/setup-vps.sh
#
# Creates user edulib-deploy, installs the wrapper + sudoers rule, generates one
# SSH key per target (staging, prod) bound to that target, and prints the values
# to paste into GitHub. Private keys exist only in a temp dir that is deleted.
# Re-running replaces both keys (old GitHub keys stop working).
set -Eeuo pipefail
umask 077

die() { printf 'ERROR %s\n' "$*" >&2; exit 1; }
trap 'printf "ERROR setup-vps.sh gagal di baris %s\n" "$LINENO" >&2' ERR
[ "$(id -u)" -eq 0 ] || die "jalankan dengan sudo"

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
USER_NAME=edulib-deploy
HOME_DIR="/home/$USER_NAME"

id "$USER_NAME" >/dev/null 2>&1 || adduser --disabled-password --gecos "" "$USER_NAME" >/dev/null

install -m 0755 -o root -g root "$HERE/edulib-deploy" /usr/local/sbin/edulib-deploy

SUDOERS=/etc/sudoers.d/edulib-deploy
printf '%s ALL=(root) NOPASSWD: /usr/local/sbin/edulib-deploy\n' "$USER_NAME" > "$SUDOERS.tmp"
chmod 0440 "$SUDOERS.tmp"
visudo -cf "$SUDOERS.tmp" >/dev/null || { rm -f "$SUDOERS.tmp"; die "sudoers tidak valid"; }
mv "$SUDOERS.tmp" "$SUDOERS"

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
install -d -m 0700 -o "$USER_NAME" -g "$USER_NAME" "$HOME_DIR/.ssh"
: > "$TMP/authorized_keys"
for t in staging prod; do
  ssh-keygen -q -t ed25519 -N "" -C "gha-edulib-$t" -f "$TMP/$t"
  printf 'restrict,command="sudo -n /usr/local/sbin/edulib-deploy %s \\"$SSH_ORIGINAL_COMMAND\\"" %s\n' \
    "$t" "$(cat "$TMP/$t.pub")" >> "$TMP/authorized_keys"
done
install -m 0600 -o "$USER_NAME" -g "$USER_NAME" "$TMP/authorized_keys" "$HOME_DIR/.ssh/authorized_keys"

# Checkouts are driven by root; keep them root-owned so git accepts them.
for d in /opt/edulib/source /opt/edulib/prod-source; do
  if [ -d "$d/.git" ]; then chown -R root:root "$d"; fi
done

IP="$(hostname -I | awk '{print $1}')"
# `sshd -T` refuses to run without /run/sshd, which Ubuntu 24.04 (socket-activated
# ssh) may not have. Read the config once into a variable: no pipe into an early
# `exit`/`grep -q`, whose SIGPIPE would abort the script under pipefail.
[ -d /run/sshd ] || install -d -m 0755 /run/sshd
SSHD_CFG="$(sshd -T 2>/dev/null || true)"
PORT="$(awk '$1=="port" && !p {p=$2} END {print p}' <<< "$SSHD_CFG")"
PORT="${PORT:-22}"
HOSTKEY="$(cut -d' ' -f1,2 /etc/ssh/ssh_host_ed25519_key.pub)"
if [ "${PORT:-22}" = 22 ]; then KNOWN="$IP $HOSTKEY"; else KNOWN="[$IP]:$PORT $HOSTKEY"; fi

warn=""
if [ -z "$SSHD_CFG" ]; then
  warn="PERINGATAN: konfigurasi sshd tidak bisa dibaca (port dianggap 22). Cek manual: sudo sshd -T | grep -E '^(port|passwordauthentication)'"
elif ! grep -qx 'passwordauthentication no' <<< "$SSHD_CFG"; then
  warn="PERINGATAN: login password SSH masih aktif. Matikan dulu sebelum membuka port SSH untuk semua IP."
fi

cat <<EOF

=== Selesai di VPS. Paste ke GitHub: ===

Settings -> Secrets and variables -> Actions -> Repository secrets
  DEPLOY_HOST          $IP   (pastikan ini IP publik VPS)
  DEPLOY_USER          $USER_NAME
  DEPLOY_KNOWN_HOSTS   $KNOWN
$( [ "${PORT:-22}" = 22 ] || echo "  DEPLOY_PORT          $PORT" )

Settings -> Environments -> staging -> secret DEPLOY_SSH_KEY:
$(cat "$TMP/staging")

Settings -> Environments -> production -> secret DEPLOY_SSH_KEY:
$(cat "$TMP/prod")

Private key di atas tidak disimpan di VPS. Setelah di-paste, bersihkan layar terminal (clear).
$warn
EOF
