import { Injectable, type OnApplicationShutdown } from "@nestjs/common";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client.js";
@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnApplicationShutdown
{
  constructor() {
    super({
      adapter: new PrismaPg({
        ...(process.env.DATABASE_URL
          ? { connectionString: process.env.DATABASE_URL }
          : {}),
        max: 5,
      }),
    });
  }
  async onApplicationShutdown() {
    await this.$disconnect();
  }
}
