# StockFlow - users and event teams

เริ่มใหม่เมื่อ 05-11-2026: เหลือโครง React + Vite + TypeScript + Material UI (Emotion), NestJS, Prisma 7 และ PostgreSQL พร้อม Docker dev/production สร้างใหม่เฉพาะผู้ใช้ Event จุดทำงาน และการมอบหมายสิทธิ์ ตามขอบเขตที่ตกลงกัน

## Structure

- `apps/web`: React + Material UI entry point, ThemeProvider/CssBaseline and user/event/team screens. Theme configuration: `src/app/theme.ts`.
- `apps/api`: NestJS application with health/readiness, authentication, user and event/team endpoints.
- `apps/api/prisma`: Prisma user/event/team schema and migrations.
- `packages/contracts`: shared API health response types.
- `docker`: Nginx reverse-proxy configuration.
- `scripts`: API watcher, smoke test and Docker stack connectivity checks.

## Run

Node.js 24.11+ (24.x) and Docker Compose are required.

```sh
npm ci
npm run db:generate
npm run docker:dev
```

Development: http://localhost:5173; API: http://localhost:3001/api/v1/health; PostgreSQL: localhost:54329.

For production-style local containers, configure `.env.production` using `.env.production.example`, then run `npm run docker:prod`. Frontend: http://localhost:8080. API and PostgreSQL stay on the Docker network.

## Checks

```sh
npm run typecheck
npm run build
npm run db:validate
npm run test:smoke
npm run test:stack
node scripts/check-stack.mjs http://127.0.0.1:8080
```

Prior implementation and database dumps were archived under `work/backups/reset-2026-11-05/` before resetting. These local backups are excluded from Docker images and version control; they may contain private data.

## First Manager

Set BOOTSTRAP_USERNAME and BOOTSTRAP_PASSWORD in .env (development) and .env.production. The API creates that Manager only when the user table is empty. Current local stacks have generated initial credentials in those files. There is no public signup. COOKIE_SECURE must be true behind HTTPS. Usernames/passwords need at least four characters.

`npm run test:team` runs authorization and CRUD tests against the separate stockflow_team_test database; see docs/verification.md.
