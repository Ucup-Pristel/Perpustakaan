#!/usr/bin/env bash
#
# Release steps for the Docker Compose backend. Called by infra/deploy/edulib-deploy
# (as root, from the checkout already moved to the release commit). See infra/README-deploy.md.
#
#   staging: build api+reader -> migrate-staging latest -> up -d --wait
#   prod:    build api+reader -> pg-portable backup -> migrate-prod latest
#            -> pin image tags in prod.env -> up -d --wait --force-recreate api reader
#
# Images are always built BEFORE migrating: the running containers keep the old
# image until `up`, and a failed build leaves the database untouched.
set -Eeuo pipefail
umask 077

TARGET="${1:?usage: deploy-docker.sh <staging|prod>}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
SHA="$(git -c safe.directory="$ROOT" rev-parse HEAD)"
PREV_SHA="${PREV_SHA:-}"

log() { printf '[deploy-docker] %s %s %s\n' "$(date -u +%FT%TZ)" "$TARGET" "$*" >&2; }
die() { printf '[deploy-docker] ERROR %s\n' "$*" >&2; exit 1; }
trap 'die "failed at line $LINENO (commit $SHA)"' ERR

case "$TARGET" in
  staging)
    ENV_FILE=/opt/edulib/staging.env
    COMPOSE=infra/compose.staging.yaml
    NGINX_CONF=infra/nginx/staging.conf
    ;;
  prod)
    ENV_FILE=/opt/edulib/prod.env
    COMPOSE=infra/compose.prod.yaml
    NGINX_CONF=infra/nginx/prod.conf
    # Shell values win over --env-file, so build and migrate use the new tags
    # while the running containers keep the old ones.
    export EDULIB_API_IMAGE="edulib-api:$SHA"
    export EDULIB_READER_IMAGE="edulib-reader:$SHA"
    ;;
  *) die "unknown target: $TARGET" ;;
esac
[ -r "$ENV_FILE" ] || die "env file not readable: $ENV_FILE"

dc() { docker compose --env-file "$ENV_FILE" -f "$COMPOSE" "$@"; }

# Sets KEY=VALUE in the env file (GNU sed -i keeps owner and mode 600).
set_env() {
  if grep -q "^$1=" "$ENV_FILE"; then
    sed -i "s|^$1=.*|$1=$2|" "$ENV_FILE"
  else
    printf '%s=%s\n' "$1" "$2" >> "$ENV_FILE"
  fi
}

nginx_changed() {
  [ -n "$PREV_SHA" ] || return 0
  ! git -c safe.directory="$ROOT" diff --quiet "$PREV_SHA" "$SHA" -- "$NGINX_CONF"
}

log "release $SHA (previous ${PREV_SHA:-unknown})"
dc config --quiet

log "build api reader"
dc build api reader

if [ "$TARGET" = prod ]; then
  log "backup before migrating"
  EDULIB_ENV_FILE="$ENV_FILE" scripts/pg-portable.sh backup

  log "migrate"
  dc run --rm -e CONFIRM_PROD_DB=edulib api node scripts/migrate-prod.js latest

  # Pin the new tags so a later manual `up` or a reboot keeps this release.
  # The previous tags stay in the history file for rollback.
  printf '%s prev=%s new=%s api=%s reader=%s\n' "$(date -u +%FT%TZ)" "${PREV_SHA:-unknown}" "$SHA" \
    "$(grep '^EDULIB_API_IMAGE=' "$ENV_FILE" | cut -d= -f2- || true)" \
    "$(grep '^EDULIB_READER_IMAGE=' "$ENV_FILE" | cut -d= -f2- || true)" \
    >> /opt/edulib/deploy-history.log
  set_env EDULIB_API_IMAGE "$EDULIB_API_IMAGE"
  set_env EDULIB_READER_IMAGE "$EDULIB_READER_IMAGE"

  log "recreate api reader"
  dc up -d --wait --force-recreate api reader
else
  log "migrate"
  dc run --rm -e CONFIRM_STAGING_DB=edulib_staging api node scripts/migrate-staging.js latest

  log "up"
  dc up -d --wait
fi

# `git checkout` replaces the bind-mounted file, so a running nginx keeps the
# old config until the container is recreated (README-portable section 9).
if nginx_changed; then
  log "nginx config changed: test and recreate nginx"
  dc run --rm --no-deps nginx nginx -t
  dc up -d --wait --force-recreate --no-deps nginx
fi

dc ps

# Disk: keep the 3 newest release images per repository; images in use are skipped.
if [ "$TARGET" = prod ]; then
  for repo in edulib-api edulib-reader; do
    old="$(docker image ls "$repo" --format '{{.Tag}}' | grep -E '^[0-9a-f]{40}$' | tail -n +4 || true)"
    for tag in $old; do docker image rm "$repo:$tag" >/dev/null 2>&1 || true; done
  done
fi
docker image prune -f >/dev/null

[ -z "${STATE:-}" ] || printf '%s\n' "$SHA" > "$STATE"

log "done: $SHA"
