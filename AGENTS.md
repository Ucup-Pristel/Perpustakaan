# Perpustakaan — Project Instructions

## Mission

Work as the senior software engineer responsible for this repository.

Make focused, production-quality changes while preserving the existing architecture.

Prefer correctness, security, simplicity, maintainability, and verified behavior over unnecessary sophistication.

Do not redesign the system unless explicitly requested.

## Architecture

This repository is a full-stack JavaScript web application.

Frontend:
- React 19
- Vite 8
- Tailwind CSS 4
- react-router-dom
- react-pdf
- React Context + localStorage for client auth state

Backend:
- Node.js 22
- Express 4
- CommonJS
- REST API
- Port 3000

Database:
- PostgreSQL 17 in production and staging
- SQLite still supported for local development and the SQLite test suite
- Knex.js (`DB_CLIENT=pg` selects PostgreSQL, otherwise SQLite)
- schema changes through Knex migrations

Object storage:
- Cloudflare R2
- PDFs and cover images belong in R2
- the database stores URLs/paths, not uploaded media files

Authentication:
- JWT
- bcrypt
- protected routes use the existing auth middleware

Search:
- `GET /api/search` (used by the frontend): Fuse.js + queryParser synonym expansion, in backend/server.js
- rust/reader ports the catalog, detail and both search routes; change a route in both places (test/reader-parity.pg.test.js compares them)
- `GET /api/contents/search`: Knex `whereILike` (ILIKE on PostgreSQL, LIKE on SQLite)

Production frontend:
- Azure Static Web Apps
- edulib.id
- www.edulib.id

Production API:
- Akamai Linode VPS, Singapore, 4 vCPU shared / 8 GB RAM
- api.edulib.id
- Docker Compose project `edulib-prod` (infra/compose.prod.yaml):
  - `edulib-prod-nginx` (nginx 1.29, the only public entry, ports 80/443, TLS)
  - `edulib-prod-api` (Express, port 3000 inside the private network only)
  - `edulib-prod-reader` (Rust read service in rust/reader, port 3002 inside the private network only; optional, Express is the fallback)
  - `edulib-prod-postgres` (PostgreSQL 17, private network only, no published port)
- Let's Encrypt via certbot webroot + infra/certbot-deploy-hook.sh
- No PM2 on the production VPS

Staging:
- separate Compose project `edulib-staging` (infra/compose.staging.yaml) with its own api, nginx and PostgreSQL database
- staging and production never share a database, role, network or Compose project

CI/CD:
- frontend deployment is handled separately through the Azure Static Web Apps workflow
- backend workflow (.github/workflows/deploy-backend.yml) runs the test gate on push/PR: lint, frontend build, syntax check, full test suite with a PostgreSQL 17 service, npm audit, Docker image build, backup/restore rehearsal
- on push to main (when repo variable DEPLOY_ENABLED is true) it then deploys staging automatically and production after Owner approval (environment `production`), via SSH to infra/deploy/edulib-deploy → scripts/deploy-docker.sh; setup in infra/README-deploy.md
- the old SSH → scripts/deploy.sh → PM2 job is manual legacy only (workflow_dispatch with a confirmation phrase); do not treat it as the production path

## Architecture Invariants

Preserve these unless explicitly asked to change them.

Do not store uploaded PDFs or covers on VPS disk.

Use Cloudflare R2 for media storage.

PostgreSQL 17 is the production database. Do not replace it during unrelated work.

Keep queries working on both PostgreSQL and SQLite while the SQLite test suite exists (for example prefer `whereILike` over `where(col, 'like', ...)`).

Do not replace Knex with another ORM.

Production runs on Docker Compose. Do not add Kubernetes, Redis, queues, or other new infrastructure without a concrete requirement. The planned Rust read service (see Roadmap) is the agreed exception, and only when that phase starts.

Migrations in production run explicitly through scripts/migrate-prod.js, never on container startup.

Backups are verified `pg_dump` files from scripts/pg-portable.sh. A copy of the Docker volume is not a backup.

Do not merge frontend and backend deployment flows.

Frontend production deployment belongs to Azure Static Web Apps.

Backend production deployment belongs to the VPS (Docker Compose).

Backend port 3000 is reserved for the Express API. It is never published to the host; only nginx is public.

Do not use port 3101 for the application; it is reserved for Hermes-related infrastructure.

## Repository Navigation

Before changing code, inspect only the relevant execution path.

For frontend work, begin in `frontend/`.

For backend/API work, begin in `backend/`.

For schema changes, inspect:
- database/migrations/
- knexfile.js
- backend/models/db.js

For production/staging infrastructure, inspect:
- infra/compose.prod.yaml, infra/compose.staging.yaml
- infra/Dockerfile.api
- infra/nginx/prod.conf, infra/nginx/staging.conf
- infra/README-portable.md, infra/README-staging.md
- scripts/migrate-prod.js, scripts/migrate-staging.js, scripts/pg-portable.sh, scripts/move-vps.sh

For CI/CD, inspect:
- .github/workflows/deploy-backend.yml
- infra/deploy/edulib-deploy, infra/deploy/setup-vps.sh, scripts/deploy-docker.sh, infra/README-deploy.md
- test/portable-rehearsal.sh

Legacy (PM2 era, not production anymore):
- scripts/deploy.sh
- nginx/ucup-edu-lib.conf

For frontend deployment, inspect the Azure Static Web Apps workflow.

Do not perform repository-wide analysis for ordinary tasks.

## Execution Protocol

For normal tasks:

understand → inspect → implement → validate → report

For bugs:

reproduce or establish evidence → trace execution path → identify root cause → fix → verify

For features:

understand existing patterns → implement smallest coherent change → test affected behavior → build when appropriate

Never claim something works unless it was actually verified.

## Scope Control

Keep ordinary changes local to the requested feature or bug.

Do not combine unrelated refactors with feature work.

Do not clean up unrelated files merely because they could be improved.

Do not rename APIs, database columns, routes, or public interfaces without checking all consumers.

Large refactors, architecture changes, repository-wide audits, dependency upgrades, and migrations require explicit user intent.

## Validation

Use the cheapest relevant validation first.

Backend changes should normally consider:
- syntax validation
- affected tests
- npm test when appropriate

Frontend changes should normally consider:
- lint
- production build
- affected behavior

Database changes should validate migrations on both SQLite and PostgreSQL.

### Running tests locally

`npm test` runs the whole suite. Most `*.pg.test.js` files use a stubbed Knex `pg` driver and need no server.

Tests that need a real PostgreSQL (for example test/import-sqlite-to-pg.test.js) are skipped unless `IMPORT_TEST_PG_ADMIN_URL` is set. To run them like CI, start a throwaway PostgreSQL 17 on port 55432 and point the variable at it:

```bash
docker run --rm -d --name edulib-test-pg -e POSTGRES_PASSWORD=local-test-only \
  -p 127.0.0.1:55432:5432 postgres:17-alpine
IMPORT_TEST_PG_ADMIN_URL=postgres://postgres:local-test-only@127.0.0.1:55432/postgres \
  JWT_SECRET=local-test-secret node --test --test-concurrency=1 test/*.test.js
docker stop edulib-test-pg
```

Never point test variables at staging or production databases.

Browser regression tests (Hero, Library, Reader) need Chrome/Chromium (`CHROME_BIN`) and `npm ci --prefix frontend`; they skip locally when unavailable and are required in CI.

Deployment-related changes require extra caution.

## Production Safety

Production systems are high-impact.

Reading production status, logs, configuration, and health information is safe and may be done proactively when relevant.

Do not perform destructive or difficult-to-reverse production actions without explicit user intent.

Be especially careful with:
- database modifications
- database restoration
- firewall configuration
- SSH configuration
- Nginx configuration
- TLS certificates
- Docker Compose services, volumes and env files on the VPS
- PostgreSQL backups and restores
- DNS
- Azure production configuration
- Git history rewriting

Never expose secrets or credentials.

Never commit `.env` files, tokens, passwords, private keys, or production credentials.

## Resource Constraints

The local development machine uses Linux Mint Cinnamon with 8 GB RAM.

Keep local workflows lightweight.

Use Docker locally only when needed (for example the throwaway PostgreSQL above or test/portable-rehearsal.sh), and stop containers afterwards.

Avoid launching many heavy services simultaneously.

Prefer targeted tests over repeated full-suite execution while iterating.

Do not use expensive parallelism without benefit.

## Completion Standard

Before finishing:

confirm the requested behavior was addressed,
run appropriate validation,
remove temporary debugging artifacts,
check for obvious regressions,
and accurately report anything that remains unverified.

## Infrastructure Status

The SQLite/PM2 → PostgreSQL/Docker Compose migration is done for production.

Verified on the VPS (2026-12-16):
- containers edulib-prod-nginx, edulib-prod-api, edulib-prod-postgres (PostgreSQL 17)
- separate staging api, nginx and PostgreSQL
- no PM2

Rules that still apply:
- Never run staging tests against production data.
- Do not modify production DNS or deployment targets without explicit authorization.
- Preserve backup and rollback capabilities (infra/README-portable.md).
- The SQLite importer (scripts/import-sqlite-to-pg.js) was for the one-time cutover. Later VPS moves use PostgreSQL backup/restore, never a SQLite re-import.

## Roadmap

Agreed priorities, in order. Do one phase at a time, each as its own focused change.

1. Remove the Karier (career) page completely.
   - delete the page, its route, navigation entries and code used only by it
   - redirect `/karier` to `/library`
   - keep `fields` and `sub_fields` data; they become Library categories and filters

2. UI refresh.
   - new logo as favicon
   - browser tab title is just "Edulib"
   - Inter for body text, Fraunces for headings
   - the orange logo color becomes the primary color
   - the navbar logo links to the landing page
   - Library comes first in navigation

3. Performance.
   - caching with Cloudflare + Nginx for public read traffic
   - load test target: 2000 concurrent readers
   - then a hybrid Rust service (Axum + SQLx) for heavy public read endpoints (catalog, content detail, search), with Nginx splitting those routes to it
   - Express stays the main API for auth, admin, upload and activity until decided otherwise
