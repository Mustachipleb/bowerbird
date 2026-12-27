import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * Every route file in `app/routes/` must be registered in `app/routes.ts`.
 *
 * React Router only bundles routes listed in the config — an unregistered
 * route file compiles, typechecks and tests fine (tests import components
 * directly), yet silently 404s in the built SPA. That is exactly what
 * happened with `$lang.how-it-works.tsx` in character pass P6-3: the page
 * existed, the tests passed, and the live build served "Page not found".
 * This guard makes that failure mode loud.
 *
 * (Vitest runs with the package directory as cwd — `apps/web`.)
 */
describe("route registration (app/routes.ts)", () => {
  it("references every route file", () => {
    const appDir = join(process.cwd(), "app");
    // Fail loudly if the cwd is not the package directory, rather than
    // silently scanning nothing.
    expect(existsSync(join(appDir, "routes")), "apps/web/app/routes not found").toBe(true);

    const config = readFileSync(join(appDir, "routes.ts"), "utf8");
    const files = readdirSync(join(appDir, "routes"))
      .filter((file) => /\.(tsx|ts|jsx|js)$/.test(file))
      .sort();

    // Sanity: the scan found the route directory at all.
    expect(files.length).toBeGreaterThan(0);

    for (const file of files) {
      expect(config, `app/routes.ts does not reference routes/${file}`).toContain(
        `routes/${file}`,
      );
    }
  });
});