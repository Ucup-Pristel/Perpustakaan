# Backend Engineering Instructions

This directory contains the Node.js Express REST API.

## Stack

Preserve the existing stack:

- Node.js 22
- Express 4
- CommonJS
- Knex.js
- PostgreSQL 17 (production, staging) and SQLite (local development, SQLite tests)
- JWT
- bcrypt
- multer
- Cloudflare R2 through the AWS S3 SDK
- Fuse.js

Do not introduce another backend framework or ORM without a concrete requirement.

Planned exception (Roadmap phase 3 in the root AGENTS.md): a separate Rust service (Axum + SQLx) for heavy public read endpoints, routed by Nginx. It does not exist yet. Express remains the main API for auth, admin, upload and activity.

## API

The backend runs on port 3000.

Maintain existing `/api/...` route conventions and response contracts.

When modifying an endpoint, inspect its frontend consumers when relevant.

Protected endpoints must continue to use the project's authentication and authorization middleware.

Admin functionality must remain protected appropriately.

## Database

PostgreSQL 17 is the production database. The client is chosen by `DB_CLIENT` (`pg` → PostgreSQL, otherwise SQLite) in backend/models/db.js and knexfile.js.

Use Knex for database access.

Queries must behave the same on PostgreSQL and SQLite. Watch for dialect differences such as case-sensitive LIKE in PostgreSQL (use `whereILike`), boolean columns, and returned insert ids. Matching `*.sqlite.test.js` / `*.pg.test.js` regression tests exist for these.

Schema changes must use the project's migration system.

Do not manually mutate the production schema as a substitute for a migration.

Do not delete, reset, truncate, replace, or restore the production database without explicit authorization.

In production, migrations run explicitly with scripts/migrate-prod.js inside the api container, never on startup. `/api/ready` stays 503 until recorded migrations match the release.

Before changing schema behavior, inspect existing migrations and all affected queries.

## Cloudflare R2

Uploaded PDFs and cover images belong in Cloudflare R2.

The VPS should not become permanent media storage.

Uploads follow the existing pattern:

request
→ multer
→ temporary disk storage
→ stream upload to Cloudflare R2
→ temporary file cleanup
→ database URL/path

Preserve this architecture.

Never expose R2 credentials.

## Authentication & Security

Treat all request input as untrusted.

Pay particular attention to:
- authentication
- authorization
- validation
- SQL/query safety
- upload restrictions
- JWT handling
- password hashing
- rate limiting
- CORS
- proxy trust
- file paths
- object-storage operations

Do not weaken Helmet, rate limiting, CORS, authentication, Nginx proxy boundaries, or authorization merely to make a feature work.

Fix the underlying integration problem instead.

## Search

There are two search endpoints:

- `GET /api/search` in backend/server.js: Fuse.js plus the queryParser synonym system. This is what the frontend (Navbar, SearchResults) calls.
- `GET /api/contents/search` in backend/routes/contents.js: Knex `whereILike` on title/tags with optional level filter.

Do not swap one approach for the other during unrelated work.

Preserve current search behavior unless the requested task concerns search.

## Production Architecture

The backend production path is:

Internet
→ edulib-prod-nginx (Docker, ports 80/443, TLS)
→ edulib-prod-api (Express on port 3000, private Docker network)
→ edulib-prod-postgres (PostgreSQL 17, private Docker network) / Cloudflare R2

Docker Compose (`restart: unless-stopped` + readiness health checks) manages the processes. There is no PM2.

Nginx terminates HTTPS.

Do not publish port 3000 or the PostgreSQL port to the host or the public internet.

## Deployment

Backend CI (.github/workflows/deploy-backend.yml) on push/PR is a test gate only:

push / pull request
→ frontend lint + build
→ backend syntax check
→ full test suite (with a PostgreSQL 17 service on 127.0.0.1:55432)
→ npm audit
→ Docker image build
→ backup/restore rehearsal (test/portable-rehearsal.sh)

There is no automatic production deploy. The Docker stack is updated manually following infra/README-portable.md: build the api image, take a verified backup with scripts/pg-portable.sh, run scripts/migrate-prod.js, restart, then check `/api/ready`.

The SSH → scripts/deploy.sh → PM2 job in the same workflow is legacy and manual only. It is not the production path.

Do not bypass tests, backups, migrations, or health checks simply to make deployment succeed.

If deployment fails, investigate the real failure.

Do not casually alter rollback behavior.

## Validation

For backend changes, use targeted checks first.

When appropriate run:

- Node syntax checks
- affected tests
- npm test

Database changes require migration verification on SQLite and PostgreSQL. See "Running tests locally" in the root AGENTS.md for a throwaway PostgreSQL on port 55432.

Production-related work should verify `/api/health` and `/api/ready` and inspect relevant logs after deployment.