import 'dotenv/config';
import { defineConfig } from 'prisma/config';

const databaseUrl = process.env.DATABASE_URL ??
  `postgresql://${encodeURIComponent(process.env.PGUSER ?? 'stockflow')}:${encodeURIComponent(process.env.PGPASSWORD ?? 'stockflow_local')}@${process.env.PGHOST ?? '127.0.0.1'}:${process.env.PGPORT ?? '54329'}/${encodeURIComponent(process.env.PGDATABASE ?? 'stockflow')}?schema=public`;

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: { url: databaseUrl },
});
