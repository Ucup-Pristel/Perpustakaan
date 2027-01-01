#!/usr/bin/env bash
#
# Move the production backend to a new VPS in one command. Run on the OLD VPS:
#
#   sudo bash /opt/edulib/prod-source/scripts/move-vps.sh <NEW-IP>
#
# The new VPS needs only: Ubuntu 24.04 and SSH login as root (Linode default:
# root password or key). The script then, over one SSH connection:
#   1. installs Docker + git on the new VPS (if missing), copies prod.env, TLS,
#      ACME dir and the backup cron, clones this repo at the same commit,
#      builds the images and starts an empty PostgreSQL        (no downtime yet)
#   2. stops api + reader here (write freeze, downtime starts), takes a backup,
#      verifies it (real restore test) and writes an integrity report
#   3. copies the dump, restores it on the new VPS, compares both reports
#      (must be identical), starts the stack and checks no migration is pending
#   4. runs infra/deploy/setup-vps.sh there and prints the GitHub secrets
# Then you change the DNS A record of api.edulib.id. Full procedure and
# rollback: infra/README-deploy.md ("Pindah VPS") and infra/README-portable.md section 6.
#
# Never deletes anything on either VPS. Refuses a new VPS that already has
# /opt/edulib/prod.env or a production database volume.
set -Eeuo pipefail
umask 077

NEW_IP="${1:-}"
SSH_PORT="${SSH_PORT:-22}"
ENV_FILE=/opt/edulib/prod.env
SRC=/opt/edulib/prod-source
REPO_URL="${REPO_URL:-https://github.com/Ucup-Pristel/Perpustakaan.git}"

FROZEN=0
WORK=""
SOCK=""
log() { printf '\n[move-vps] %s %s\n' "$(date -u +%FT%TZ)" "$*" >&2; }
die() { printf '\n[move-vps] ERROR %s\n' "$*" >&2; exit 1; }
# Runs on every exit, so a `die` after the freeze also prints the rollback.
on_exit() {
  local rc=$?
  if [ "$rc" -ne 0 ] && [ "$FROZEN" = 1 ]; then
    cat >&2 <<EOF

[move-vps] Production LAMA masih di-stop (api + reader). DNS belum diubah.
[move-vps] Untuk batal dan menyalakan lagi production lama:
[move-vps]   cd $SRC && sudo docker compose --env-file $ENV_FILE -f infra/compose.prod.yaml start api reader
EOF
  fi
  if [ -n "$SOCK" ]; then ssh -S "$SOCK" -O exit "root@$NEW_IP" 2>/dev/null || true; fi
  if [ -n "$WORK" ]; then rm -rf "$WORK"; fi
}
trap on_exit EXIT
trap 'printf "\n[move-vps] GAGAL di baris %s.\n" "$LINENO" >&2' ERR

[ "$(id -u)" -eq 0 ] || die "jalankan dengan sudo"
[[ "$NEW_IP" =~ ^[0-9a-fA-F:.]+$ ]] || die "usage: sudo bash scripts/move-vps.sh <IP-VPS-BARU>"
[ -r "$ENV_FILE" ] || die "tidak ada $ENV_FILE (jalankan di VPS production lama)"
[ -d "$SRC/.git" ] || die "tidak ada checkout $SRC"
cd "$SRC"

g() { git -c safe.directory="$SRC" "$@"; }
dc() { docker compose --env-file "$ENV_FILE" -f infra/compose.prod.yaml "$@"; }
SHA="$(g rev-parse HEAD)"
dc ps --status running --services | grep -x postgres > /dev/null || die "postgres production tidak jalan di VPS ini"
TLS_DIR="$(grep '^TLS_DIR=' "$ENV_FILE" | cut -d= -f2-)"
ACME_DIR="$(grep '^ACME_WEBROOT=' "$ENV_FILE" | cut -d= -f2-)"
[ -f "$TLS_DIR/fullchain.pem" ] && [ -f "$TLS_DIR/privkey.pem" ] || die "sertifikat tidak ditemukan di $TLS_DIR"

# One SSH connection for everything: the password (if any) is asked once.
WORK="$(mktemp -d)"
SOCK="$WORK/ssh.sock"
SSH_OPTS=(-p "$SSH_PORT" -o ControlPath="$SOCK" -o ServerAliveInterval=30 -o StrictHostKeyChecking=accept-new)
log "menghubungkan ke root@$NEW_IP (kalau diminta, masukkan password root VPS baru)"
ssh "${SSH_OPTS[@]}" -o ControlMaster=yes -o ControlPersist=yes -fN "root@$NEW_IP"
r() { ssh "${SSH_OPTS[@]}" "root@$NEW_IP" "$@"; }        # remote command reads our stdin
rn() { ssh -n "${SSH_OPTS[@]}" "root@$NEW_IP" "$@"; }    # never touches our stdin
# Runs the script on our stdin (a heredoc) on the new VPS. The script is
# uploaded first and run with stdin on /dev/null: piped into `bash -s`,
# `docker compose exec -T`/`run` inside it would read the rest of the script
# as their own input, and the remaining lines would silently never run.
rscript() {
  local f args="" a
  f="$(r 'f=$(mktemp /tmp/edulib-move.XXXXXX) && cat > "$f" && echo "$f"')"
  for a in "$@"; do args+=" $(printf '%q' "$a")"; done
  if rn "bash $f$args"; then
    rn "rm -f $f"
  else
    a=$?
    rn "rm -f $f" || true
    return "$a"
  fi
}

[ "$(rn hostname -I | awk '{print $1}')" != "$(hostname -I | awk '{print $1}')" ] || die "IP baru sama dengan VPS ini"
rn 'test ! -e /opt/edulib/prod.env' || die "VPS baru sudah punya /opt/edulib/prod.env. Dihentikan supaya tidak menimpa apa pun."
rn 'if command -v docker >/dev/null && docker volume inspect edulib-prod_pgdata >/dev/null 2>&1; then exit 1; fi' \
  || die "VPS baru sudah punya volume edulib-prod_pgdata. Dihentikan."

cat <<EOF

Akan memindahkan production:
  dari  $(hostname) ($(hostname -I | awk '{print $1}'))
  ke    $NEW_IP
  commit $SHA

Tahap 1 (siapkan VPS baru) tanpa downtime. Tahap 2 menghentikan api + reader
di VPS INI sampai DNS dipindah. Ketik IP baru untuk lanjut:
EOF
read -r answer
[ "$answer" = "$NEW_IP" ] || die "dibatalkan"

# ---------- 1. Prepare the new VPS (no downtime) ----------
log "1/4 install Docker + git di VPS baru (kalau belum ada)"
rscript <<'REMOTE'
set -Eeuo pipefail
export DEBIAN_FRONTEND=noninteractive
if ! command -v docker >/dev/null || ! docker compose version >/dev/null 2>&1; then
  apt-get update -qq
  apt-get install -y -qq ca-certificates curl git
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" \
    > /etc/apt/sources.list.d/docker.list
  apt-get update -qq
  apt-get install -y -qq docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi
command -v git >/dev/null || apt-get install -y -qq git
docker compose version
install -d -m 0755 /opt/edulib
install -d -m 0700 /var/backups/edulib
REMOTE

log "1/4 kirim prod.env, TLS, ACME, konfigurasi backup offsite dan cron backup"
EXTRA=()
for f in /opt/edulib/offsite.env /opt/edulib/offsite.pass; do
  if [ -f "$f" ]; then EXTRA+=("${f#/}"); fi
done
tar -C / -cf - "${ENV_FILE#/}" "${TLS_DIR#/}" "${ACME_DIR#/}" "${EXTRA[@]}" | r 'tar -C / -xf - && chmod 600 /opt/edulib/prod.env'
if [ -f /etc/cron.d/edulib-backup ]; then
  r 'cat > /etc/cron.d/edulib-backup' < /etc/cron.d/edulib-backup
fi

log "1/4 clone repo di commit $SHA, build image, nyalakan PostgreSQL kosong"
rscript "$REPO_URL" "$SHA" <<'REMOTE'
set -Eeuo pipefail
cd /opt/edulib
[ -d prod-source/.git ] || git clone -q "$1" prod-source
git -C prod-source fetch -q origin
git -C prod-source checkout -q --detach "$2"
chmod 0755 prod-source/infra/postgres/init-app-role.sh
cd prod-source
DC="docker compose --env-file /opt/edulib/prod.env -f infra/compose.prod.yaml"
$DC config --quiet
$DC build api reader
$DC up -d --wait postgres
REMOTE

# ---------- 2. Freeze writes here, backup, verify ----------
log "2/4 stop api + reader di VPS lama (downtime mulai)"
FROZEN=1
dc stop api reader

log "2/4 backup terakhir + verify (restore test)"
DUMP="$(EDULIB_ENV_FILE="$ENV_FILE" scripts/pg-portable.sh backup < /dev/null | tail -1)"
[ -f "$DUMP" ] || die "file backup tidak ditemukan: $DUMP"
EDULIB_ENV_FILE="$ENV_FILE" scripts/pg-portable.sh verify "$DUMP" < /dev/null
EDULIB_ENV_FILE="$ENV_FILE" scripts/pg-portable.sh report < /dev/null > "$WORK/old.report"
[ -s "$WORK/old.report" ] || die "report database lama kosong"

# ---------- 3. Restore on the new VPS ----------
log "3/4 kirim backup ke VPS baru"
NAME="$(basename "$DUMP")"
tar -C "$(dirname "$DUMP")" -cf - "$NAME" "$NAME.sha256" | r 'tar -C /var/backups/edulib -xf -'

log "3/4 restore + bandingkan isi database"
rscript "$NAME" > "$WORK/new.report" <<'REMOTE'
set -Eeuo pipefail
cd /var/backups/edulib && sha256sum -c --quiet "$1.sha256" >&2
cd /opt/edulib/prod-source
export EDULIB_ENV_FILE=/opt/edulib/prod.env
CONFIRM_RESTORE=edulib-prod/edulib scripts/pg-portable.sh restore "/var/backups/edulib/$1" >&2
scripts/pg-portable.sh report
REMOTE
[ -s "$WORK/new.report" ] || die "report database baru kosong (restore atau report tidak selesai)"
diff "$WORK/old.report" "$WORK/new.report" >&2 || die "isi database lama dan baru BERBEDA. VPS baru jangan dipakai."
log "isi database identik (tabel, jumlah baris, checksum, sequence)"

log "3/4 nyalakan stack di VPS baru"
rscript "$SHA" <<'REMOTE'
set -Eeuo pipefail
cd /opt/edulib/prod-source
DC="docker compose --env-file /opt/edulib/prod.env -f infra/compose.prod.yaml"
$DC up -d --wait
$DC run --rm api node scripts/migrate-prod.js status | tee /dev/stderr | grep -E 'pending: 0$' > /dev/null
echo "$1" > /opt/edulib/deployed-prod.sha
$DC ps
REMOTE

# ---------- 4. Deploy access for GitHub ----------
log "4/4 setup deploy otomatis di VPS baru"
rn 'bash /opt/edulib/prod-source/infra/deploy/setup-vps.sh'

FROZEN=0
cat <<EOF

[move-vps] SELESAI. VPS baru $NEW_IP sudah jalan dengan data yang sama.
Production lama di VPS ini tetap di-stop (api + reader) supaya tidak ada tulisan ganda.

Langkah kamu:
  1. Cek dulu tanpa mengubah DNS (dari laptop):
       curl --resolve api.edulib.id:443:$NEW_IP https://api.edulib.id/api/ready
  2. Cloudflare DNS: ubah A record api.edulib.id ke $NEW_IP.
  3. GitHub: ganti secret sesuai output di atas (DEPLOY_HOST, DEPLOY_KNOWN_HOSTS,
     DEPLOY_SSH_KEY di environment staging dan production).
  4. Linode Firewall VPS baru: buka 22, 80, 443.
  5. Setelah DNS pindah: pasang certbot di VPS baru (infra/README-portable.md 3b).
  6. Biarkan VPS lama mati-tapi-utuh minimal 7 hari sebelum dihapus.

Batal sebelum DNS diubah: di VPS ini jalankan
  cd $SRC && sudo docker compose --env-file $ENV_FILE -f infra/compose.prod.yaml start api reader
EOF
