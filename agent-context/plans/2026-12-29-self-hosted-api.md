# Plan: Self-hosted Fastify API and server hosting

Status: proposed (awaiting user approval to start)
Decisions: [0001 API layout and hosting](../decisions/0001-api-layout-and-hosting.md)

## Goal

Add a Fastify + TypeScript API backed by the existing self-hosted PostgreSQL on the ZimaOS server, for more sophisticated apps. Ultimately host both the API and the Astro site on the personal server.

## Findings

- The site is static Astro 7 + React 19 deployed to GitHub Pages. [`.github/workflows/deploy.yml`](../../.github/workflows/deploy.yml) builds on every push to `main`.
- [`site.config.mjs`](../../site.config.mjs) reads `SITE_URL` and `BASE_PATH`, so moving off GitHub Pages is configuration only.
- Root [`tsconfig.json`](../../tsconfig.json) includes `**/*`, and [`eslint.config.js`](../../eslint.config.js) covers the whole repo. `api/` must be excluded or given its own config. Vitest only includes `tests/**`.
- The existing bulletin board uses Apps Script (`PUBLIC_BULLETIN_SCRIPT_URL`, `Code.gs`, `NOTE_LIMITS` in `model.ts`). It is the natural first API consumer.
- Mixed content: an HTTPS site cannot call an HTTP LAN API.

## Differences from the earlier agent plan

- Use `api/` at the repo root, not `apps/web` + `apps/api`. Skip `packages/shared`.
- Add rate limiting, a body size limit, and auth before public exposure.
- Add migrations, backups, and a GHCR image pipeline.
- Use the bulletin board as the first real app, not only a throwaway `notes` table.

## Steps

### Phase 0 - Inspect the server (read-only over SSH; blocks Phase 2)

- [ ] `docker ps` and `docker inspect` the Postgres container: name, networks, aliases, volumes, host port mapping, init env vars.
- [ ] `docker network ls` / `docker network inspect`: confirm a user-defined bridge so name resolution works.
- [ ] In `psql`, list databases and roles. Create a new app database and a non-superuser role scoped to it. Show the SQL to the user before running. Do not touch existing data.
- [ ] `uname -m` to confirm the image build architecture.

### Phase 1 - Scaffold the API (parallel with Phase 0)

- [ ] `api/package.json`, `tsconfig.json`, `.env.example`. Dependencies: `fastify`, `pg`, `@fastify/cors`, `@fastify/helmet`, `@fastify/rate-limit`, `zod`. Dev: `typescript`, `tsx`, `vitest`, `@types/pg`.
- [ ] Layout: `src/server.ts` (listens on `0.0.0.0`), `app.ts` (`buildApp()` factory), `config.ts` (zod-validated env), `db/pool.ts`, `db/migrate.ts` (plain SQL runner over `db/migrations/*.sql`), `plugins/` (cors, helmet, rate-limit, error handler that hides internals), `routes/`.
- [ ] Endpoints: `GET /api/health`, `GET /api/db-health` (`SELECT 1`, generic 503 on failure), `GET` and `POST /api/notes` (zod validation, parameterized SQL, size-limited body). First migration creates `notes`.
- [ ] Vitest tests with `app.inject()` for validation, error shape, and health.
- [ ] Root configs: add `api` to `exclude` in `tsconfig.json`, add `api/` to ESLint ignores, review `.prettierignore`. Add `api/.dockerignore` and extend `.gitignore` for `api/.env`.

### Phase 2 - Containerize and deploy (depends on 0 and 1)

- [ ] Multi-stage `api/Dockerfile`: `npm ci` and `tsc`, then slim runtime, non-root user, `HEALTHCHECK` on `/api/health`. Migrations run on start or as a one-shot.
- [ ] `api/docker-compose.yml`: network `external: true` with the real name from Phase 0, env-driven config, `restart: unless-stopped`, `DB_HOST` is the Postgres container name or alias on port 5432, no host-mapped DB port.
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
- Phase 0 only adds a new role and database, with the SQL shown to the user first.

## Open questions

1. Migration tool: hand-rolled SQL runner (default) or `node-pg-migrate`.
2. Auth: single admin API key now (default), user accounts later if an app needs them.

## Progress log

- 2026-12-29: Plan drafted. User chose `api/` at root, GHCR + Portainer deploy, domain to be purchased, and moving the site to the server as a later phase.
