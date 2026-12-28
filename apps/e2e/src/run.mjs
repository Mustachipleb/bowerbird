// E2E entry point (`pnpm --filter @bowerbird/e2e test:e2e` or the root
// `pnpm test:e2e`): brings up the stack + geckodriver, runs the node:test
// suite against them, tears everything down, and propagates the test exit
// code. One process tree, clean signals — no orphaned browsers or servers.
import { spawn } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import {
  resolveChromedriver,
  resolveChromiumBin,
  resolveFirefoxBin,
  resolveGeckodriver,
  startWebDriver,
} from "./gecko.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const packageDir = resolve(here, "..");
const testOutputDir = join(packageDir, "test-output");

const GECKO_PORT = Number(process.env.E2E_GECKO_PORT ?? "3126");

/** Children we started — killed on any failure path so nothing is orphaned. */
const children = [];

function killAll() {
  for (const child of children) {
    if (child.exitCode === null) child.kill("SIGTERM");
  }
}

async function main() {
  // 1. The stack (migrations, seed code, SMTP sink, API, SPA+proxy).
  const stack = spawn(process.execPath, [join(here, "stack.mjs")], {
    cwd: packageDir,
    stdio: ["ignore", "pipe", "inherit"],
  });
  children.push(stack);

  let stackOut = "";
  const ready = await new Promise((resolveReady, rejectReady) => {
    const timer = setTimeout(() => {
      rejectReady(new Error(`stack did not become ready within 90s. Output:\n${stackOut}`));
    }, 90_000);
    stack.stdout.on("data", (chunk) => {
      const text = chunk.toString();
      stackOut += text;
      process.stdout.write(text);
      const line = text.split("\n").find((l) => l.startsWith("E2E-STACK-READY "));
      if (line !== undefined) {
        clearTimeout(timer);
        resolveReady(JSON.parse(line.slice("E2E-STACK-READY ".length)));
      }
    });
    stack.on("error", rejectReady);
    stack.on("exit", (code) => {
      clearTimeout(timer);
      rejectReady(new Error(`stack exited early (code ${code}). Output:\n${stackOut}`));
    });
  });

  // 2. The WebDriver backend: firefox (default — geckodriver) or
  // chromium (E2E_BROWSER=chromium — chromedriver; the flake dev shell
  // ships a version-matched pair). Both speak the same W3C client.
  const chromium = process.env.E2E_BROWSER === "chromium";
  let driverUrl;
  let browserBinEnv;
  if (chromium) {
    const chromedriver = resolveChromedriver();
    if (chromedriver === null) {
      throw new Error(
        "chromedriver not found. Nix: the dev shell provides it (chromium + " +
          "chromedriver are version-matched by the flake); otherwise set E2E_CHROMEDRIVER. " +
          "Browser: E2E_CHROMIUM_BIN or `chromium` on PATH.",
      );
    }
    const driver = await startWebDriver({ port: GECKO_PORT, binary: chromedriver });
    children.push(driver.child);
    driverUrl = driver.url;
    browserBinEnv = { E2E_CHROMIUM_BIN: resolveChromiumBin() ?? "" };
  } else {
    const geckodriver = resolveGeckodriver();
    if (geckodriver === null) {
      throw new Error(
        "geckodriver not found. Install it (nix: `nix run nixpkgs#geckodriver`, " +
          "CI: the download step in .github/workflows/ci.yml) or set E2E_GECKODRIVER. " +
          "Firefox: E2E_FIREFOX_BIN or `firefox` on PATH.",
      );
    }
    const driver = await startWebDriver({ port: GECKO_PORT, binary: geckodriver });
    children.push(driver.child);
    driverUrl = driver.url;
    browserBinEnv = { E2E_FIREFOX_BIN: resolveFirefoxBin() ?? "" };
  }

  // 3. The suite itself.
  const tests = spawn(process.execPath, ["--test", "tests/e2e.test.mjs"], {
    cwd: packageDir,
    stdio: "inherit",
    env: {
      ...process.env,
      E2E_BASE_URL: ready.webUrl,
      E2E_GECKO_URL: driverUrl,
      E2E_INVITE_CODE: ready.inviteCode,
      E2E_MAIL_INBOX: ready.inboxFile,
      E2E_BROWSER: chromium ? "chromium" : "firefox",
      ...browserBinEnv,
    },
  });
  children.push(tests);

  const exitCode = await new Promise((resolveCode) => {
    tests.on("exit", (code) => resolveCode(code ?? 1));
  });

  // 4. Teardown — every child we started (the suite has already exited).
  killAll();
  stack.kill("SIGTERM");
  // Give the stack a moment to clean its children; then make sure.
  await new Promise((r) => setTimeout(r, 500));
  if (stack.exitCode === null) stack.kill("SIGKILL");

  process.exit(exitCode === 0 ? 0 : 1);
}

main().catch((err) => {
  killAll();
  process.stderr.write(
    `\n[e2e] ${err instanceof Error ? (err.stack ?? err.message) : String(err)}\n`,
  );
  process.exit(1);
});
