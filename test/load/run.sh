#!/usr/bin/env bash
#
# Load test of the production Compose stack on a throwaway copy with synthetic
# books. It only ever targets the stack it starts itself on loopback.
#
#   docker build -f infra/Dockerfile.api -t edulib-api:load .
#   docker build -f infra/Dockerfile.reader -t edulib-reader:load .
#   EDULIB_API_IMAGE=edulib-api:load test/load/run.sh
set -Eeuo pipefail
umask 077

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
PROJECT=edulib-load
IMAGE="${EDULIB_API_IMAGE:-edulib-api:load}"
K6=grafana/k6:2.4.0@sha256:d41bb79cd8de5a7ad619b53570e3712633e8bff0937010a5c6c57a4747e7a276
READERS="${READERS:-2000}"
BOOKS="${BOOKS:-1000}"
PORT=18543
WORK="$(mktemp -d)"
dc() { docker compose --env-file "$WORK/env" -p "$PROJECT" -f "$ROOT/infra/compose.prod.yaml" -f "$WORK/override.yaml" "$@"; }

[ -z "$(docker ps -aq --filter "label=com.docker.compose.project=$PROJECT")" ] || { echo "project $PROJECT already exists" >&2; exit 1; }
trap 'dc down -v --remove-orphans >/dev/null 2>&1 || true; rm -rf "$WORK"' EXIT

rnd() { openssl rand -hex 24; }
mkdir -p "$WORK/tls" "$WORK/acme"
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj '/CN=load.test' \
  -keyout "$WORK/tls/privkey.pem" -out "$WORK/tls/fullchain.pem" 2>/dev/null
cat > "$WORK/env" <<ENV
POSTGRES_ADMIN_USER=edulib_admin
POSTGRES_ADMIN_PASSWORD=$(rnd)
APP_DB_NAME=edulib
APP_DB_USER=edulib_app
APP_DB_PASSWORD=$(rnd)
JWT_SECRET=$(rnd)
FRONTEND_URL=https://edulib.id
RESEND_API_KEY=synthetic
MAIL_FROM=Load <no-reply@example.invalid>
PASSWORD_RESET_BASE_URL=https://edulib.id
R2_ACCOUNT_ID=synthetic
R2_ACCESS_KEY_ID=synthetic
R2_SECRET_ACCESS_KEY=synthetic
R2_BUCKET_NAME=synthetic
R2_PUBLIC_URL=https://r2.example.invalid
TLS_DIR=$WORK/tls
ACME_WEBROOT=$WORK/acme
EDULIB_API_IMAGE=$IMAGE
EDULIB_READER_IMAGE=${EDULIB_READER_IMAGE:-edulib-reader:load}
EDULIB_BIND=127.0.0.1
EDULIB_HTTP_PORT=18542
EDULIB_HTTPS_PORT=$PORT
ENV
# Test only: trust CF-Connecting-IP from the Docker gateway, so every simulated
# reader has its own IP and its own rate-limit budget, as behind Cloudflare.
printf 'set_real_ip_from 172.16.0.0/12;\nset_real_ip_from 192.168.0.0/16;\n' > "$WORK/load.conf"
cat > "$WORK/override.yaml" <<YAML
services:
  nginx:
    volumes:
      - $WORK/load.conf:/etc/nginx/conf.d/load.conf:ro
YAML
chmod 755 "$WORK" "$WORK/tls" "$WORK/acme"; chmod 644 "$WORK/tls/fullchain.pem" "$WORK/load.conf"

dc up -d --wait postgres >/dev/null
dc run --rm --no-deps -e CONFIRM_PROD_DB=edulib api node scripts/migrate-prod.js latest >/dev/null
dc exec -T postgres sh -c 'psql -X -v ON_ERROR_STOP=1 -q -U "$APP_DB_USER" -d "$APP_DB_NAME"' <<SQL
INSERT INTO fields (slug, name, sort_order) SELECT 'bidang-' || n, 'Bidang ' || n, n FROM generate_series(1, 8) n;
INSERT INTO sub_fields (field_id, slug, name, sort_order)
  SELECT 1 + n % 8, 'sub-' || n, 'Sub Bidang ' || n, n FROM generate_series(1, 40) n;
INSERT INTO contents (sub_field_id, title, author, description, level, content_type, file_url, cover_url, tags)
  SELECT 1 + n % 40,
         (ARRAY['Pengantar','Dasar','Praktik','Analisis','Teori'])[1 + n % 5] || ' ' ||
         (ARRAY['Komputer','Pemasaran','Algoritma','Jaringan','Desain','Matematika','Basis Data'])[1 + n % 7] || ' ' || n,
         'Penulis ' || n % 90,
         'Buku ini membahas konsep, contoh kasus, dan latihan untuk pembaca umum. Jilid ' || n || '.',
         1 + n % 4, 'pdf', '/pdfs/' || n || '.pdf', '/covers/' || n || '.png', '["umum","belajar"]'
  FROM generate_series(1, $BOOKS) n;
ANALYZE;
SQL
dc up -d --wait --no-build api nginx >/dev/null

# Guard: a second reader must get a fresh quota, otherwise the test measures 429s.
left() { curl -sk -D - -o /dev/null -H "CF-Connecting-IP: $1" "https://127.0.0.1:$PORT/api/health" | tr -d '\r' | awk -F': ' 'tolower($1)=="ratelimit-remaining"{print $2}'; }
a="$(left 10.9.9.1)"; b="$(left 10.9.9.2)"
[ -n "$a" ] && [ "$a" = "$b" ] || { echo "simulated readers share one rate limit ($a, $b)" >&2; exit 1; }

for run in express/uncached express/cached reader/uncached reader/cached; do
  stack="${run%/*}"; mode="${run#*/}"
  if [ "$run" = reader/uncached ]; then
    dc up -d --wait --no-build reader >/dev/null
    # Only Express sends a CSP header. nginx needs a moment to find the new name.
    for i in $(seq 1 30); do
      curl -sk -D - -o /dev/null "https://127.0.0.1:$PORT/api/contents?limit=1&_=$i" | grep -qi '^content-security-policy:' || break
      [ "$i" -lt 30 ] || { echo "catalog is not served by the reader" >&2; exit 1; }
      sleep 2
    done
  fi
  docker run --rm --network host --ulimit nofile=65535:65535 -v "$ROOT/test/load/readers.js:/readers.js:ro" \
    -e BASE_URL="https://127.0.0.1:$PORT" -e READERS="$READERS" -e BOOKS="$BOOKS" -e MODE="$mode" -e STACK="$stack" \
    "$K6" run --quiet --no-usage-report /readers.js > "$WORK/$mode.md" 2> "$WORK/$mode.err" &
  k6=$!
  sleep 120
  stats="$(docker stats --no-stream --format '{{.Name}}: CPU {{.CPUPerc}}, memory {{.MemUsage}}' | grep "^$PROJECT" || true)"
  wait "$k6" || { tail -20 "$WORK/$mode.err" >&2; exit 1; }
  cat "$WORK/$mode.md"; printf '\nAt full load:\n\n%s\n\n' "$(sed 's/^/- /' <<< "$stats")"
  # Connections dropped by nginx itself would be blamed on the API: show why.
  errors="$(dc logs --no-color --no-log-prefix --since 4m nginx 2>&1 | grep -E '\[(crit|alert|emerg|error)\]' \
    | sed -E 's/^[^[]*//; s/[0-9]+#[0-9]+: \*?[0-9]*//; s/, client:.*//; s/"[^"]*"/"..."/g; s/[0-9]{3,}/N/g' | sort | uniq -c | sort -rn | head -5 || true)"
  printf 'nginx errors:\n\n```\n%s\n```\n\n' "${errors:-none}"
  # Let the API drain before the next mode, so it does not inherit a backlog.
  dc restart api >/dev/null; dc up -d --wait --no-build api nginx >/dev/null
done
