# Docker

`compose.yaml` runs development with source mounts and watchers. Web uses port 5173, API 3001 and PostgreSQL 54329. `compose.production.yaml` builds a static frontend served by Nginx on port 8080 and a compiled NestJS API. Production API/database ports are not exposed.

Configure `.env.production` with POSTGRES_PASSWORD before starting production. Set BOOTSTRAP_USERNAME/BOOTSTRAP_PASSWORD for the initial Manager, SESSION_COOKIE separately for dev/prod, and COOKIE_SECURE=true behind HTTPS. Keep secrets out of version control.

Start: `npm run docker:dev` / `npm run docker:prod`.
Stop without deleting data: `npm run docker:dev:stop` / `npm run docker:prod:stop`.

The migration service is retained for future Prisma migrations. The migration service creates the new user/event/team schema. API readiness checks database connectivity only.
