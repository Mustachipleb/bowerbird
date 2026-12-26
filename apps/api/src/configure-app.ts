import { type INestApplication } from "@nestjs/common";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";

/**
 * Single source of truth for HTTP-level app wiring. Shared by the production
 * bootstrap (main.ts) and the e2e tests, so tests exercise the real
 * prefix/OpenAPI configuration instead of a parallel copy.
 *
 * TODO(M1): DTO validation via a Zod validation pipe (spec/architecture:
 * "DTOs validated with Zod via a shared pipe"). Nest's built-in ValidationPipe
 * requires class-validator, which this project deliberately does not use.
 */
export function configureApp(app: INestApplication): void {
  // All routes live under /api (Caddy proxies /api/* to this service).
  app.setGlobalPrefix("api");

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
