import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { type INestApplication } from "@nestjs/common";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import express from "express";
import type { NextFunction, Request, Response } from "express";

import { ErrorEnvelopeFilter } from "./common/error-envelope.filter.js";

/**
 * The self-hosted Newsreader subsets the magic-link landing page serves
 * (design.md §3.7). Two locations, first hit wins:
 *   1. dist/public/fonts — production: `pnpm build` copies public/ into
 *      dist/ and the runtime image ships dist only (apps/api/Dockerfile).
 *   2. <package>/public/fonts — the dev tree: `nest start --watch` wipes
 *      dist on every rebuild (deleteOutDir), so dev falls back to the
 *      committed source files instead of 404ing between builds.
 */
function fontAssetDir(): string {
  const here = dirname(fileURLToPath(import.meta.url));
  const dist = join(here, "public", "fonts");
  const source = join(here, "..", "public", "fonts");
  if (existsSync(dist)) return dist;
  if (existsSync(source)) return source;
  return dist;
}

/**
 * Single source of truth for HTTP-level app wiring. Shared by the production
 * bootstrap (main.ts) and the e2e tests, so tests exercise the real
 * prefix/OpenAPI configuration instead of a parallel copy.
 *
 * DTO validation (architecture §4): request bodies go through `ZodPipe`
 * (`src/common/zod.pipe.ts`) with schemas from `packages/contracts`, applied
 * per route — e.g. `@Body(new ZodPipe(intakeRequestSchema))`. Nest's built-in
 * ValidationPipe is deliberately not used (it requires class-validator).
 */
export function configureApp(app: INestApplication): void {
  // All routes live under /api (Caddy proxies /api/* to this service).
  app.setGlobalPrefix("api");

  // Static, cacheable font files for the magic-link landing page — mounted
  // BEFORE the no-store middleware below so fonts are the one thing here a
  // shared cache may keep. They are public, static, user-independent bytes
  // (the same subsets the web app self-hosts), so caching them is honest.
  // Nest's global prefix does not apply to app.use: this lives at /fonts.
  app.use(
    "/fonts",
    express.static(fontAssetDir(), {
      index: false,
      redirect: false,
      maxAge: "7d",
    }),
  );

  // Privacy/cache hygiene (audit F4 + P0-9): every API response — session
  // data, profiles, photo bytes, auth redirects, the magic-link landing — is
  // `private, no-store`: shared caches and proxies never retain it, and
  // browsers revalidate per request. Applied once here so no route can
  // forget it (the photo routes used to set it individually).
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader("Cache-Control", "private, no-store");
    next();
  });

  // Every non-2xx carries the { code, message } envelope the contracts
  // promise — including framework-generated errors (multer upload limits,
  // throttler 429s) that bypass throw-site envelopes. Envelopes built by
  // throw sites pass through untouched.
  app.useGlobalFilters(new ErrorEnvelopeFilter());

  // OpenAPI 3 document: served at /api/docs (UI) and /api/docs-json (spec).
  const openapiConfig = new DocumentBuilder()
    .setTitle("Bowerbird API")
    .setDescription(
      "REST API for the Bowerbird dating platform. See bowerbird-spec.md for product rules.",
    )
    .setVersion("0.0.0")
    .build();
  const document = SwaggerModule.createDocument(app, openapiConfig);
  SwaggerModule.setup("api/docs", app, document, {
    jsonDocumentUrl: "api/docs-json",
  });
}
