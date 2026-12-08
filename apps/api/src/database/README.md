# Database layer

DatabaseService provides PostgreSQL readiness using SELECT 1. It supports DATABASE_URL or standard PG environment variables and does not create business tables.

Prisma configuration and an empty schema are retained in `apps/api/prisma` for the next design. There is no domain Prisma service or bootstrap account yet.
