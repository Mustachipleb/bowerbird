// Geckodriver + Firefox resolution and startup for the e2e suite.
//
// Why geckodriver/WebDriver instead of Playwright's bundled browsers: the
// suite must run unmodified on the developer machines (NixOS — where generic
// Linux binaries are refused by the stub loader and Playwright's downloads
// cannot run) and on GitHub's ubuntu runners. A nix-built Firefox + a
// nix-built geckodriver work on NixOS; on CI, geckodriver is fetched in the
// setup step and the preinstalled Firefox is used. See architecture §7.
import { spawn } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

const STORE = "/nix/store";

/** Find an executable: env override → PATH → nix store glob (NixOS). */
function resolveBinary(name, envVar, storePattern) {
  const fromEnv = process.env[envVar];
  if (fromEnv !== undefined && fromEnv.length > 0) {
    if (!existsSync(fromEnv)) {
      throw new Error(`${envVar}=${fromEnv} does not exist`);
    }
    return fromEnv;
  }
  for (const dir of (process.env.PATH ?? "").split(":")) {
    if (dir.length === 0) continue;
    const candidate = join(dir, name);
    if (existsSync(candidate)) return candidate;
  }
  if (existsSync(STORE)) {
    const matches = readdirSync(STORE)
      .filter((entry) => storePattern.test(entry) && !entry.endsWith(".drv"))
      .sort();
    const newest = matches.at(-1);
    if (newest !== undefined) {
      const candidate = join(STORE, newest, "bin", name);
      if (existsSync(candidate)) return candidate;
    }
  }
  return null;
}

/** geckodriver binary, or null (caller decides whether that is fatal). */
export function resolveGeckodriver() {
  return resolveBinary("geckodriver", "E2E_GECKODRIVER", /-geckodriver-[0-9]/);
}

/**
 * Firefox binary, or null — geckodriver then looks for `firefox` on its own
 * PATH (CI) and fails there if missing; the e2e runner surfaces that error.
 */
export function resolveFirefoxBin() {
  return resolveBinary("firefox", "E2E_FIREFOX_BIN", /-firefox-[0-9]/);
}

/**
 * Start geckodriver on `port` and wait until its /status answers.
 * Returns `{ url, child }`.
 */
export async function startGeckodriver({ port, binary }) {
  const args = ["--port", String(port), "--host", "127.0.0.1"];
  const child = spawn(binary, args, { stdio: ["ignore", "pipe", "pipe"] });
  let stderr = "";
  child.stderr.on("data", (chunk) => {
    stderr += chunk.toString();
  });

  const url = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`geckodriver exited (code ${child.exitCode}): ${stderr.slice(0, 400)}`);
    }
    try {
      const res = await fetch(`${url}/status`, { signal: AbortSignal.timeout(1000) });
      if (res.ok) return { url, child };
    } catch {
      // not up yet
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  child.kill("SIGTERM");
  throw new Error(`geckodriver did not become ready on :${port}: ${stderr.slice(0, 400)}`);
}
