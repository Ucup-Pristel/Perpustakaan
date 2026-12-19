#!/usr/bin/env bash
#
# Edulib :: encrypted offsite copy of a pg-portable backup to Google Cloud Storage.
# Uses only bash, openssl and curl (SigV4 with a GCS HMAC key): nothing to install.
#
#   export OFFSITE_ENV_FILE=/opt/edulib/offsite.env   # required, outside git, mode 600
#   scripts/backup-offsite.sh upload  <file.sql.gz>   # verify .sha256, encrypt, upload both
#   scripts/backup-offsite.sh check                   # upload a tiny test object (proves key + bucket)
#   scripts/backup-offsite.sh decrypt <file.sql.gz.enc> <out.sql.gz>   # on any machine
#
# offsite.env:
#   OFFSITE_BUCKET=edulib-backup-xxxx       # private bucket, us-central1 (free tier)
#   OFFSITE_LOCATION=us-central1
#   OFFSITE_HMAC_ID=GOOG1E...               # HMAC key of a service account that may only
#   OFFSITE_HMAC_SECRET=...                 # create objects in that bucket (write-only)
#   OFFSITE_PASSPHRASE_FILE=/opt/edulib/offsite.pass
#
# Keep a copy of the passphrase OUTSIDE the VPS (password manager): without it
# the offsite copies cannot be decrypted. Retention is a bucket lifecycle rule,
# not this script, so a stolen write-only key cannot delete history.
set -Eeuo pipefail
umask 077

log() { printf '[backup-offsite] %s %s\n' "$(date -u +%FT%TZ)" "$*" >&2; }
die() { printf '[backup-offsite] ERROR %s\n' "$*" >&2; exit 1; }

# AES-256-CBC with PBKDF2. Integrity is checked after decrypt against the
# plaintext .sha256 that is uploaded beside each archive.
CIPHER=(-aes-256-cbc -pbkdf2 -iter 200000 -md sha256)

load_env() {
  : "${OFFSITE_ENV_FILE:?set OFFSITE_ENV_FILE to the offsite env file outside the repo}"
  [ -r "$OFFSITE_ENV_FILE" ] || die "env file not readable: $OFFSITE_ENV_FILE"
  # shellcheck disable=SC1090
  set -a; . "$OFFSITE_ENV_FILE"; set +a
  : "${OFFSITE_BUCKET:?missing OFFSITE_BUCKET}" "${OFFSITE_HMAC_ID:?missing OFFSITE_HMAC_ID}"
  : "${OFFSITE_HMAC_SECRET:?missing OFFSITE_HMAC_SECRET}" "${OFFSITE_PASSPHRASE_FILE:?missing OFFSITE_PASSPHRASE_FILE}"
  OFFSITE_LOCATION="${OFFSITE_LOCATION:-us-central1}"
  [[ "$OFFSITE_BUCKET" =~ ^[a-z0-9][a-z0-9._-]{1,61}[a-z0-9]$ ]] || die "invalid bucket name"
  [ -s "$OFFSITE_PASSPHRASE_FILE" ] || die "passphrase file missing or empty: $OFFSITE_PASSPHRASE_FILE"
}

# curl reads the HMAC pair from a config on stdin, so the secret never shows in argv/ps.
gcs() {
  local method="$1" object="$2"; shift 2
  printf 'user = "%s:%s"\n' "$OFFSITE_HMAC_ID" "$OFFSITE_HMAC_SECRET" |
    curl --config - --fail-with-body --silent --show-error --retry 3 \
      --aws-sigv4 "aws:amz:${OFFSITE_LOCATION}:s3" -X "$method" "$@" \
      "https://storage.googleapis.com/${OFFSITE_BUCKET}/${object}"
}

put_file() {
  local file="$1" object="$2" hash
  hash="$(sha256sum -- "$file" | awk '{print $1}')"
  gcs PUT "$object" -H "x-amz-content-sha256: $hash" -H 'Content-Type: application/octet-stream' \
    --upload-file "$file" > /dev/null
}

case "${1:-}" in
  upload)
    file="${2:-}"
    [ -f "$file" ] || die "backup not found: $file"
    [ -f "$file.sha256" ] || die "checksum missing: $file.sha256"
    load_env
    expected="$(awk 'NR == 1 { print $1 }' "$file.sha256")"
    actual="$(sha256sum -- "$file" | awk '{print $1}')"
    [ "$expected" = "$actual" ] || die "checksum mismatch for $file"
    name="$(basename -- "$file")"
    tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
    openssl enc "${CIPHER[@]}" -salt -pass "file:$OFFSITE_PASSPHRASE_FILE" -in "$file" -out "$tmp/$name.enc"
    put_file "$tmp/$name.enc" "postgres/$name.enc"
    put_file "$file.sha256" "postgres/$name.sha256"
    log "uploaded gs://$OFFSITE_BUCKET/postgres/$name.enc ($(stat -c %s "$tmp/$name.enc") bytes)"
    ;;
  check)
    load_env
    tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
    printf 'edulib offsite check %s\n' "$(date -u +%FT%TZ)" > "$tmp/check.txt"
    put_file "$tmp/check.txt" "check/$(date -u +%Y%m%dT%H%M%SZ).txt"
    log "OK: write to gs://$OFFSITE_BUCKET works"
    ;;
  decrypt)
    in="${2:-}"; out="${3:-}"
    [ -f "$in" ] && [ -n "$out" ] || die "usage: decrypt <file.sql.gz.enc> <out.sql.gz>"
    [ ! -e "$out" ] || die "refusing to overwrite $out"
    pass="${OFFSITE_PASSPHRASE_FILE:-}"
    [ -n "$pass" ] || die "set OFFSITE_PASSPHRASE_FILE to a file holding the passphrase"
    openssl enc -d "${CIPHER[@]}" -pass "file:$pass" -in "$in" -out "$out"
    log "decrypted to $out; compare with: sha256sum $out  (against the .sha256 from the bucket)"
    ;;
  *)
    sed -n '3,12p' "$0" >&2
    exit 2
    ;;
esac
