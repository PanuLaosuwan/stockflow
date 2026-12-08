import { Injectable, Logger, type OnApplicationShutdown } from "@nestjs/common";
import { Pool } from "pg";

@Injectable()
export class DatabaseService implements OnApplicationShutdown {
  private readonly logger = new Logger(DatabaseService.name);
  private readonly pool = new Pool({
    ...(process.env.DATABASE_URL
      ? { connectionString: process.env.DATABASE_URL }
      : {}),
    max: 5,
    connectionTimeoutMillis: 2000,
    query_timeout: 2000,
    idleTimeoutMillis: 10000,
  });

  constructor() {
    // Never expose connection strings or driver errors through the health API.
    this.pool.on("error", () =>
      this.logger.warn("Idle database connection lost"),
    );
  }

  async isReady(): Promise<boolean> {
    try {
      const result = await this.pool.query<{ value: number }>(
        "SELECT 1 AS value",
      );
      return result.rows[0]?.value === 1;
    } catch {
      return false;
    }
  }

  async onApplicationShutdown(): Promise<void> {
    await this.pool.end();
  }
}
