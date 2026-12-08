import {
  Controller,
  Get,
  Header,
  ServiceUnavailableException,
} from "@nestjs/common";
import type { HealthResponse, ReadinessResponse } from "@stockflow/contracts";
import { DatabaseService } from "../../database/database.service.js";

@Controller("health")
export class HealthController {
  constructor(private readonly database: DatabaseService) {}

  @Get()
  @Header("Cache-Control", "no-store")
  getHealth(): HealthResponse {
    return { status: "ok", service: "stockflow-api" };
  }

  @Get("ready")
  @Header("Cache-Control", "no-store")
  async getReadiness(): Promise<ReadinessResponse> {
    if (!(await this.database.isReady())) {
      throw new ServiceUnavailableException({
        status: "unavailable",
        database: "unavailable",
      });
    }
    return { status: "ok", service: "stockflow-api", database: "ok" };
  }
}
