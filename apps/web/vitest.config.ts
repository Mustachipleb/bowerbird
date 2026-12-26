import { defineConfig } from "vitest/config";

// Test-only Vite config: same resolution as vite.config.ts, but without the
// React Router vite plugin — its dev-server Fast-Refresh preamble does not
// apply under Vitest, and the tests import components/libraries directly
// (no route virtual modules involved).
export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  test: {
    environment: "happy-dom",
    include: ["test/**/*.test.{ts,tsx}"],
  },
});
