// Browser + WebDriver resolution and startup for the e2e suite.
//
// Why WebDriver instead of Playwright's bundled browsers: the suite must run
// unmodified on the developer machines (NixOS — where generic Linux binaries
// are refused by the stub loader and Playwright's downloads cannot run) and
// on GitHub's ubuntu runners. Nix-built browsers + drivers work on NixOS; on
// CI the drivers are fetched in the setup step and the preinstalled browsers
// are used. See architecture §7.
//
// Two backends share this module and the same W3C client (src/driver.mjs):
//   - firefox  (default): geckodriver — what CI runs;
//   - chromium: chromedriver — the flake's devShell ships a version-matched
//     chromium + chromedriver pair (chromedriver requires an exact browser
//     version match), selected with E2E_BROWSER=chromium.
import { spawn } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

const STORE = "/nix/store";

/**
 * Find an executable: env override → PATH → nix store glob (NixOS).
 * `storeExclude` drops store entries that match a second pattern (e.g. the
 * `-sandbox` wrapper variants, which are not the plain browser package).
 */
function resolveBinary(name, envVar, storePattern, storeExclude) {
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
      .filter(
        (entry) =>
          storePattern.test(entry) &&
          !entry.endsWith(".drv") &&
          (storeExclude === undefined || !storeExclude.test(entry)),
      )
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

/** chromedriver binary, or null (caller decides whether that is fatal). */
export function resolveChromedriver() {
  return resolveBinary("chromedriver", "E2E_CHROMEDRIVER", /-chromedriver-[0-9]/);
}

/**
 * Chromium binary, or null — chromedriver then looks for `chromium`/
 * `chrome` on its own PATH; the runner surfaces the failure. The `-sandbox`
 * wrapper variants are excluded (the plain package is what the flake pins).
 */
export function resolveChromiumBin() {
  return resolveBinary("chromium", "E2E_CHROMIUM_BIN", /-chromium-[0-9]/, /-sandbox$/);
}

/**
 * Start a W3C WebDriver implementation (geckodriver or chromedriver — both
 * speak `--port`/`--host` and answer GET /status) on `port` and wait until
 * it is ready. `env` overrides the child environment (the chromium backend
 * runs with LD_LIBRARY_PATH stripped — see run.mjs). Returns
 * `{ url, child }`.
 */
export async function startWebDriver({ port, binary, env }) {
  // chromedriver 159 rejects space-separated flags when spawned directly
  // ("Invalid port. Exiting...") — it wants `--port=N`. geckodriver takes
  // both forms; the suite's CI path uses the separated one, so branch.
  const isChromeDriver = binary.includes("chromedriver");
  const args = isChromeDriver
    ? [`--port=${port}`, "--host=127.0.0.1"]
    : ["--port", String(port), "--host", "127.0.0.1"];
  const child = spawn(binary, args, {
    stdio: ["ignore", "pipe", "pipe"],
    ...(env === undefined ? {} : { env }),
  });
  let stderr = "";
  child.stderr.on("data", (chunk) => {
    stderr += chunk.toString();
  });

  const url = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`driver exited (code ${child.exitCode}): ${stderr.slice(0, 400)}`);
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
  throw new Error(`driver did not become ready on :${port}: ${stderr.slice(0, 400)}`);
}
