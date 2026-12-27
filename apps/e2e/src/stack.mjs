// The e2e stack: one command that brings up everything the browser suite
// needs — test-database guard, migrations, a genesis invite code, the SMTP
// sink, the API and the built SPA (with an /api proxy) — then stays alive
// until killed. run.mjs spawns this as a child and reads the READY line.
//
// Deliberately dependency-free (node: built-ins only) so it runs anywhere
// node runs. The database is the shared local dev Postgres
// (deploy/compose.dev.yml locally, the CI service container in CI); the
// suite never truncates it — every run uses a fresh invite code and a
// timestamped member email (the integration suite's truncate cleans up
// after runs like these).
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, statSync } from "node:fs";
import { createConnection } from "node:net";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { startSmtpSink } from "./smtp-sink.mjs";
import { startWebServer } from "./web-server.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "..", "..", "..");
const apiDir = join(repoRoot, "apps", "api");
const webClientDir = join(repoRoot, "apps", "web", "build", "client");
const testOutputDir = join(repoRoot, "apps", "e2e", "test-output");

const API_PORT = Number(process.env.E2E_API_PORT ?? "3123");
const WEB_PORT = Number(process.env.E2E_WEB_PORT ?? "3124");
const SMTP_PORT = Number(process.env.E2E_SMTP_PORT ?? "3125");
const DATABASE_URL =
  process.env.E2E_DATABASE_URL ?? "postgresql://bowerbird:bowerbird@localhost:5432/bowerbird";

/** Fail early with the exact remedy when a build artefact is missing. */
function requiredBuild(name, path) {
  if (!existsSync(path)) {
    throw new Error(
      `Missing ${name} (${path}). Build first: pnpm test:e2e from the repo root ` +
        `builds contracts/API/web before running this suite.`,
    );
  }
  return path;
}

function run(command, args, env) {
  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn(command, args, {
      cwd: repoRoot,
      env: { ...process.env, ...env },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let out = "";
    let err = "";
    child.stdout.on("data", (chunk) => {
      out += chunk.toString();
      process.stdout.write(chunk);
    });
    child.stderr.on("data", (chunk) => {
      err += chunk.toString();
      process.stderr.write(chunk);
    });
    child.on("error", rejectPromise);
    child.on("exit", (code) => {
      if (code === 0) {
        resolvePromise(out);
      } else {
        rejectPromise(
          new Error(`${command} ${args.join(" ")} exited ${code}: ${err.slice(0, 500)}`),
        );
      }
    });
  });
}

/** Poll a TCP port until it accepts connections. */
async function waitForTcp(port, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const ok = await new Promise((resolveOk) => {
      const socket = createConnection({ host: "127.0.0.1", port });
      socket.once("connect", () => {
        socket.destroy();
        resolveOk(true);
      });
      socket.once("error", () => {
        socket.destroy();
        resolveOk(false);
      });
    });
    if (ok) return;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`API did not start listening on :${port} within ${timeoutMs}ms`);
}

export async function startStack() {
  mkdirSync(testOutputDir, { recursive: true });
  const node = process.execPath;

  // 0. Destructive-setup guard (audit P0-8) — the API's own unit-tested
  //    guard, reused from the build so there is one source of truth.
  const guardPath = requiredBuild(
    "the API build",
    join(apiDir, "dist", "config", "test-db-guard.js"),
  );
  const guard = await import(pathToFileURL(guardPath).href);
  guard.assertTestDatabaseUrl(DATABASE_URL);

  // 1. Migrations (idempotent — drizzle tracks applied files).
  await run(node, [requiredBuild("the API build", join(apiDir, "dist", "db", "migrate.js"))], {
    DATABASE_URL,
  });

  // 2. One genesis invite code through the operator seed tool (its stdout is
  //    the operator interface by design — the suite parses the code from it).
  const seedOut = await run(
    node,
    [requiredBuild("the API build", join(apiDir, "dist", "scripts", "seed.js")), "--genesis", "1"],
    { DATABASE_URL },
  );
  const codeLine = seedOut
    .split("\n")
    .map((line) => line.trim())
    .find((line) => /^[0-9A-Z]{16}$/.test(line));
  if (codeLine === undefined) {
    throw new Error(`Could not parse a genesis invite code from seed output:\n${seedOut}`);
  }

  // 3. SMTP sink (stands in for Mailpit — no external service at test time).
  const inboxFile = join(testOutputDir, `mail-${Date.now()}.jsonl`);
  const sink = await startSmtpSink({ port: SMTP_PORT, inboxFile });

  // 4. The API — development mode (the memory-mail refusal is production
  //    only; session cookies are non-Secure outside production, which plain
  //    HTTP needs). Storage goes to a scratch dir, never /data/photos.
  const apiMain = requiredBuild("the API build", join(apiDir, "dist", "main.js"));
  const apiChild = spawn(node, [apiMain], {
    cwd: apiDir,
    env: {
      ...process.env,
      NODE_ENV: "development",
      PORT: String(API_PORT),
      DATABASE_URL,
      WEB_APP_URL: `http://127.0.0.1:${WEB_PORT}`,
      MAIL_MODE: "smtp",
      SMTP_HOST: "127.0.0.1",
      SMTP_PORT: String(sink.port),
      SMTP_FROM: "Bowerbird <no-reply@bowerbird.test>",
      LOG_LEVEL: "info",
      STORAGE_LOCAL_DIR: join(testOutputDir, `photos-${Date.now()}`),
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  apiChild.stdout.on("data", (chunk) => process.stdout.write(`[api] ${chunk}`));
  apiChild.stderr.on("data", (chunk) => process.stderr.write(`[api] ${chunk}`));
  await waitForTcp(API_PORT);

  // 5. The built SPA with the /api proxy (Caddy's job in production).
  requiredBuild("the web build", join(webClientDir, "index.html"));
  const web = await startWebServer({ root: webClientDir, port: WEB_PORT, apiPort: API_PORT });

  const ready = {
    webUrl: `http://127.0.0.1:${web.port}`,
    apiUrl: `http://127.0.0.1:${API_PORT}`,
    smtpPort: sink.port,
    inboxFile,
    inviteCode: codeLine,
  };

  let shuttingDown = false;
  const shutdown = async () => {
    if (shuttingDown) return;
    shuttingDown = true;
    apiChild.kill("SIGTERM");
    await Promise.allSettled([web.close(), sink.close()]);
    process.exit(0);
  };
  process.on("SIGTERM", () => void shutdown());
  process.on("SIGINT", () => void shutdown());
  apiChild.on("exit", (code) => {
    if (!shuttingDown) {
      process.stderr.write(`[stack] API exited unexpectedly (code ${code})\n`);
      process.exit(1);
    }
  });

  // This line IS the readiness protocol run.mjs waits for.
  // eslint-disable-next-line no-console
  console.log(`E2E-STACK-READY ${JSON.stringify(ready)}`);
  return ready;
}

// CLI mode: `node src/stack.mjs` runs the stack and stays alive.
const isDirectRun =
  process.argv[1] !== undefined &&
  import.meta.url === new URL(`file://${resolve(process.argv[1])}`).href;

if (isDirectRun) {
  startStack().catch((err) => {
    process.stderr.write(`${err instanceof Error ? (err.stack ?? err.message) : String(err)}\n`);
    process.exit(1);
  });
}
