# Plan: Self-hosted Fastify API and server hosting

Status: in progress (Phase 1 and the Docker files done locally; Phase 0 inspection done, awaiting network choice and role creation)
Decisions: [0001 API layout and hosting](../decisions/0001-api-layout-and-hosting.md)

## Current state and next action

- Done: `api/` foundation (endpoints, migrations, tests, Dockerfile, compose, `.env.example`), root config tweaks, server inspection.
- Blocked on the user: choose how the API reaches Postgres (option A or B under Phase 0), and run a read-only check of the existing `sawyersite` database.
- Then: create role `sawyersite_app`, run migrations against the real DB, add the GHCR workflow, deploy via Portainer.
- Working notes: agents cannot drive the user's SSH terminal or authenticate to the server. The user runs commands (with `sudo docker ...`) and pastes output. Never ask for passwords or paste them into the repo.

## Goal

Add a Fastify + TypeScript API backed by the existing self-hosted PostgreSQL on the ZimaOS server, for more sophisticated apps. Ultimately host both the API and the Astro site on the personal server.

## Findings

- The site is static Astro 7 + React 19 deployed to GitHub Pages. [`.github/workflows/deploy.yml`](../../.github/workflows/deploy.yml) builds on every push to `main`.
- [`site.config.mjs`](../../site.config.mjs) reads `SITE_URL` and `BASE_PATH`, so moving off GitHub Pages is configuration only.
- Root [`tsconfig.json`](../../tsconfig.json) includes `**/*`, and [`eslint.config.js`](../../eslint.config.js) covers the whole repo. Resolved: `api` is excluded from the root typecheck and `api/dist/` from ESLint; root ESLint and Prettier still check `api/` sources. Vitest only includes `tests/**`, so API tests run separately from `api/`.
- The existing bulletin board uses Apps Script (`PUBLIC_BULLETIN_SCRIPT_URL`, `Code.gs`, `NOTE_LIMITS` in `model.ts`). It is the natural first API consumer.
- Mixed content: an HTTPS site cannot call an HTTP LAN API.

## Differences from the earlier agent plan

- Use `api/` at the repo root, not `apps/web` + `apps/api`. Skip `packages/shared`.
- Add rate limiting, a body size limit, and auth before public exposure.
- Add migrations, backups, and a GHCR image pipeline.
- Use the bulletin board as the first real app, not only a throwaway `notes` table.

## Steps

### Phase 0 - Inspect the server (inspection is read-only over SSH; blocks Phase 2)

- [x] `docker ps` and `docker inspect` the Postgres container. Findings: container `postgresql`, image `postgres:17.4`, restart `unless-stopped`, bind mount `/DATA/AppData/postgresql/data`, only on the default `bridge` network (no aliases), host port 5432 published on all interfaces, init env `POSTGRES_DB=casaos`, `POSTGRES_USER=casaos`. Docker needs `sudo` on ZimaOS. Portainer and Adminer run alongside.
- [x] `docker network ls`: Postgres is on default `bridge`, so containers cannot resolve it by name. An unused `postgresql_default` network exists.
- [ ] Choose how the API reaches Postgres. Option A (recommended): create `sawyersite_net` and run a live `docker network connect sawyersite_net postgresql` (no restart, volume untouched; must be repeated if ZimaOS recreates the container). Option B: API uses the host-published port 5432 via `host-gateway`, no change to Postgres but depends on the LAN-exposed port. Record the choice in a new decision file.
- [ ] In `psql`, existing state: only role is superuser `casaos`; databases `casaos`, `postgres`, and an already existing `sawyersite` (owned by `casaos`; contents not yet checked). Still to do: check `sawyersite` is empty, then create limited role `sawyersite_app` (password typed interactively in psql, never shared) with CONNECT on the database and USAGE+CREATE on schema `public`. Show the SQL to the user before running.
- [x] `uname -m`: `x86_64`, so the default `linux/amd64` image is correct.

### Phase 1 - Scaffold the API (parallel with Phase 0)

- [x] `api/package.json`, `tsconfig.json`, `.env.example`. Dependencies: `fastify`, `pg`, `@fastify/cors`, `@fastify/helmet`, `@fastify/rate-limit`, `zod`. Dev: `typescript`, `tsx`, `vitest`, `@types/pg`.
- [x] Layout: `src/server.ts` (listens on `0.0.0.0`), `app.ts` (`buildApp()` factory), `config.ts` (zod-validated env), `db/pool.ts`, `db/migrate.ts` (plain SQL runner over `api/migrations/*.sql`, outside `src/` so compiled output finds it), `plugins/` (cors, helmet, rate-limit, error handler that hides internals), `routes/`.
- [x] Endpoints: `GET /api/health`, `GET /api/db-health` (`SELECT 1`, generic 503 on failure), `GET` and `POST /api/notes` (zod validation, parameterized SQL, size-limited body). First migration creates `notes`.
- [x] Vitest tests with `app.inject()` and a fake DB for validation, error shape, health, CORS, and rate limiting. Not yet run against a real Postgres.
- [x] Root configs: `api` excluded in root `tsconfig.json`, `api/dist/` ignored in ESLint (root ESLint and Prettier lint `api/` sources), `api/.dockerignore` added. `.gitignore` already covers `.env` at any depth.

### Phase 2 - Containerize and deploy (depends on 0 and 1)

- [x] Multi-stage `api/Dockerfile`: `npm ci` and `tsc`, then slim runtime, non-root user, `HEALTHCHECK` on `/api/health`. Migrations run on container start (idempotent, advisory-locked). Image build not yet tested; Docker is not installed on the dev workstation.
- [x] `api/docker-compose.yml`: network `external: true` named by `POSTGRES_NETWORK` (real value comes from Phase 0), env-driven config, `restart: unless-stopped`, `DB_HOST` is the Postgres container name or alias on port 5432, no host-mapped DB port.
- [ ] `.github/workflows/api.yml` filtered to `api/**`: typecheck, test, Docker build, push `ghcr.io/sawyer-dev/sawyersite-api` with sha and `latest` tags on `main`. Add `paths-ignore: api/**` to `deploy.yml`.
- [ ] Deploy as a Portainer stack with env vars set in the Portainer UI. Verify health and db-health on the LAN, then recreate the container and confirm data persists.
- [ ] Scheduled `pg_dump` backup.

### Phase 3 - Public access and protection (depends on 2; needs domain)

- [ ] Buy a domain, add it to Cloudflare, run `cloudflared` on the same Docker network, and route the hostname to the API (later to Caddy).
- [ ] Admin API key hook for moderation routes. Rate-limit anonymous routes. Production CORS limited to the exact site origin.

### Phase 4 - Frontend integration (depends on 1; testable on localhost)

- [ ] Add `PUBLIC_API_BASE_URL` to the root `.env.example`, a small typed fetch client in `src/lib/`, and pass the variable through `deploy.yml`.

### Phase 5 - Host the site on the server (depends on 3; later)

- [ ] Caddy (or nginx) container serves `dist/` and proxies `/api/*` to Fastify. The tunnel points to Caddy.
- [ ] Build with `SITE_URL=https://<domain>` and `BASE_PATH=/`. Add a CI job to publish the `dist` image or artifact. Retire GitHub Pages once verified.

### Phase 6 - Bulletin board migration (depends on 4)

- [ ] Add a `bulletin_notes` table with pending/approved status, limits reused from `NOTE_LIMITS`, and an authenticated moderation endpoint. Retire `Code.gs`.

## Verification

1. Root `npm run check` still passes with `api/` present.
2. In `api/`, typecheck and tests pass, and `docker build api/` succeeds.
3. On the LAN, `/api/health` and `/api/db-health` return 200. A bad `POST /api/notes` body returns 400 with no internals. Stopping Postgres makes `db-health` return a generic 503.
4. Recreating the stack keeps notes data. `docker inspect` shows the Postgres container and volume unchanged.
5. Through the tunnel: HTTPS works, CORS allows only the site origin, rate limiting returns 429, and moderation routes return 401 without a token.

## Scope

- Excluded: `apps/web` restructure, `packages/shared`, an ORM, Kubernetes, and any change to the existing Postgres container, volume, or data.
- Phase 0 only adds a new limited role (the `sawyersite` database already exists), with the SQL shown to the user first. The one possible change to the existing container is attaching it to a new network (option A).

## Open questions

1. Network approach A vs B (see Phase 0).
2. Migration tool: hand-rolled SQL runner (default) or `node-pg-migrate`.
3. Auth: single admin API key now (default), user accounts later if an app needs them.
4. Later hardening: Postgres is published on all host interfaces with only a superuser role; restrict the port binding (ZimaOS app settings) and confirm the router does not forward 5432.

## Progress log

- 2026-12-29: Plan drafted. User chose `api/` at root, GHCR + Portainer deploy, domain to be purchased, and moving the site to the server as a later phase.
- 2026-12-29: Phase 1 implemented in `api/` (20 tests pass, typecheck and build clean, root `lint`/`typecheck`/`test` still pass). Built server smoke-tested: `/api/health` 200, `/api/db-health` 503 with no DB. Dockerfile and compose written. Next: Phase 0 server inspection, then the GHCR workflow and Portainer deploy.
- 2026-12-29: Phase 0 inspection done (see Phase 0). Postgres is only on default `bridge` and published on host port 5432 with only a superuser role; follow-ups: pick network approach, create limited role, consider restricting the published port later.
