import { Test } from "@nestjs/testing";
import { ServiceUnavailableException } from "@nestjs/common";

import { DB } from "../db/db.module.js";
import { HealthController } from "./health.controller.js";
import { HealthService } from "./health.service.js";

function buildController(db: { execute: () => Promise<unknown> }) {
  return Test.createTestingModule({
    controllers: [HealthController],
    providers: [HealthService, { provide: DB, useValue: db }],
  }).compile();
}

describe("HealthController", () => {
  it("reports ok when the database answers, validated against the contract", async () => {
    const moduleRef = await buildController({ execute: async () => [] });
    const controller = moduleRef.get(HealthController);
    await expect(controller.getHealth()).resolves.toEqual({ status: "ok", database: "ok" });
  });

  it("answers 503 with the degraded contract when the database is down", async () => {
    const moduleRef = await buildController({
      execute: async () => {
        throw new Error("connection refused");
      },
    });
    const controller = moduleRef.get(HealthController);
    await expect(controller.getHealth()).rejects.toThrow(ServiceUnavailableException);
    await expect(controller.getHealth()).rejects.toMatchObject({
      response: { status: "degraded", database: "unavailable" },
    });
  });
});
