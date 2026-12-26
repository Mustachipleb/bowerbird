import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import request from "supertest";

import { AppModule } from "../src/app.module.js";
import { configureApp } from "../src/configure-app.js";

describe("Bowerbird API (e2e)", () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    // Same wiring as production (main.ts) — prefix, validation, OpenAPI.
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it("GET /api/health returns the contract payload", async () => {
    const response = await request(app.getHttpServer()).get("/api/health").expect(200);
    expect(response.body).toEqual({ status: "ok" });
  });

  it("serves the OpenAPI document describing /api/health", async () => {
    const response = await request(app.getHttpServer()).get("/api/docs-json").expect(200);
    expect(response.body.openapi).toBeDefined();
    expect(response.body.paths["/api/health"]).toBeDefined();
  });
});
