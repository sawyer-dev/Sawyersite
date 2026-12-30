# 0001 - API layout and hosting

Date: 2026-12-29

## Decisions

1. The API lives in `api/` at the repo root with its own `package.json`. The site stays where it is. A full `apps/web` + `apps/api` restructure was rejected because it would break CI, deploy, and root lint/typecheck/format configuration for little benefit.
2. Stack: Node 22, TypeScript, Fastify, `pg`, zod. No ORM. Plain-SQL migrations.
3. Deployment: GitHub Actions builds an image and pushes it to GHCR. Portainer on the ZimaOS server pulls it as a stack. No source checkout is needed on the server.
4. The API joins a Docker network shared with the PostgreSQL container (declared `external: true`) and connects on the internal port. Postgres is never exposed to the internet. The existing Postgres container, data, and volume are never recreated or removed. Server inspection found Postgres only on the default `bridge` network (no name resolution), so a shared user-defined network is needed; the exact approach is pending (see the plan, Phase 0). Only a least-privilege role is added; the `sawyersite` database already exists.
5. Public access: a domain to be purchased, with Cloudflare Tunnel (`cloudflared` container) for HTTPS. The site is currently on GitHub Pages (HTTPS), so a plain-HTTP LAN API is unusable from it because of mixed-content blocking.
6. The Astro site will later move onto the server. Caddy serves the static `dist/` and proxies `/api/*` to Fastify, giving same-origin requests and no production CORS. `SITE_URL` and `BASE_PATH` already support this.
7. Auth: a single admin API key checked in a Fastify hook for moderation routes. Anonymous submit and read routes are rate-limited. User accounts are deferred until an app needs them.
8. The bulletin board (currently Google Apps Script) is the first real app to migrate to the API.
