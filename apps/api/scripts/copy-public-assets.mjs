#!/usr/bin/env node
/* eslint-disable no-console -- ops script: stdout is its user interface. */
/**
 * Copy apps/api/public → apps/api/dist/public after `nest build`.
 *
 * tsc compiles TypeScript only — the self-hosted Newsreader subsets the
 * magic-link landing page references (design.md §3.7) are committed under
 * public/fonts and must land in dist for the runtime image (which ships
 * dist + migrations only, see apps/api/Dockerfile). Runs as the second
 * half of `pnpm --filter @bowerbird/api build`.
 */
import { cp } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const packageRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

try {
  await cp(join(packageRoot, "public"), join(packageRoot, "dist", "public"), {
    recursive: true,
  });
} catch (error) {
  console.error(`copy-public-assets: ${error.message}`);
  process.exit(1);
}
console.log("public assets copied to dist/public (fonts for the magic-link landing)");