import { CountsController } from "./modules/team/counts.controller.js";
import { MovementsController } from "./modules/team/movements.controller.js";
import { ReceiptsController } from "./modules/team/receipts.controller.js";
import { ProductsController } from "./modules/team/products.controller.js";
import { PrismaService } from "./database/prisma.service.js";
import { TeamService } from "./modules/team/team.service.js";
import { TeamController } from "./modules/team/team.controller.js";
import { Module } from "@nestjs/common";
import { DatabaseService } from "./database/database.service.js";
import { HealthController } from "./modules/health/health.controller.js";

@Module({
  controllers: [
    HealthController,
    TeamController,
    ProductsController,
    ReceiptsController,
    MovementsController,
    CountsController,
  ],
  providers: [DatabaseService, PrismaService, TeamService],
})
export class AppModule {}
