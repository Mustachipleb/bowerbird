import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import request from "supertest";

import { AppModule } from "../src/app.module.js";
import { configureApp } from "../src/configure-app.js";

/**
 * M1 API e2e: health + OpenAPI against the real app wiring.
 *
 * Requires a database (health checks it): start `deploy/compose.dev.yml`
 * Postgres locally, or the CI service container; run migrations first via
 * `pnpm --filter @bowerbird/api db:migrate` (the integration suite applies
 * them automatically — this suite only needs the schema to exist, which
 * prepareDatabase also guarantees).
 */
describe("Bowerbird API (e2e)", () => {
  let app: INestApplication;

  beforeAll(async () => {
    // MAIL_MODE=memory is fixed by test/setup-test-env.ts before imports.
    const { prepareDatabase } = await import("./helpers/db.js");
    await prepareDatabase();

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

  it("GET /api/health returns the contract payload with the database up", async () => {
    const response = await request(app.getHttpServer()).get("/api/health").expect(200);
    expect(response.body).toEqual({ status: "ok", database: "ok" });
  });

  it("every response is private, no-store (shared caches never retain it)", async () => {
    // Audit F4 + P0-9: one global middleware (configure-app.ts) — verified
    // here on a success and a framework error response.
    const ok = await request(app.getHttpServer()).get("/api/health").expect(200);
    expect(ok.headers["cache-control"]).toBe("private, no-store");
    const missing = await request(app.getHttpServer()).get("/api/does-not-exist").expect(404);
    expect(missing.headers["cache-control"]).toBe("private, no-store");
  });

  it("serves the OpenAPI document describing the M1 surface", async () => {
    const response = await request(app.getHttpServer()).get("/api/docs-json").expect(200);
    expect(response.body.openapi).toBeDefined();
    expect(response.body.paths["/api/health"]).toBeDefined();
    // M1 identity surface is documented:
    for (const path of [
      "/api/auth/magic-link",
      "/api/auth/session",
      "/api/auth/logout",
      "/api/invites/redeem",
      "/api/invites",
      "/api/invites/balance",
      "/api/intake",
    ]) {
      expect(response.body.paths[path]).toBeDefined();
    }
  });
});
