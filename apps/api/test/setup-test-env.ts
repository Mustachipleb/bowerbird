import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Test environment — must run before the test file's module graph is
// evaluated (setupFiles guarantee that; see Jest docs: they execute before
// the test file is imported).
//
// Why this file exists: @nestjs/config v12's `ConfigModule.forRoot()` reads
// process.env *at import time* (the decorator runs when config.module.ts is
// imported — long before any `beforeAll`). Setting env vars in beforeAll is
// therefore too late; the app would already have validated its config.
// In production this is correct behaviour (the process environment is fixed
// at launch); in tests it means env must be in place before the first import.
//
// MAIL_MODE=memory: the identity suite reads magic-link URLs from captured
// messages instead of delivering over SMTP. Forced (not `??=`) so the suite
// behaves identically no matter what the surrounding shell exports.
process.env.MAIL_MODE = "memory";

// LOG_LEVEL=silent: the test suites capture what they need explicitly (see
// the logging tests) — pino's request logs would otherwise drown the output
// of every request the integration/e2e apps serve.
process.env.LOG_LEVEL = "silent";

// STORAGE_LOCAL_DIR: the local photo driver would default to /data/photos
// (the Docker-volume path in production). Tests write to a fresh temp
// directory instead — forced for the same reason as MAIL_MODE, and unique per
// run so parallel suites never see each other's artifacts.
process.env.STORAGE_DRIVER = "local";
process.env.STORAGE_LOCAL_DIR = join(tmpdir(), `bowerbird-photos-test-${randomUUID()}`);

// JOBS_ENABLED=false: the pg-boss scheduler must not race the tests — they
// drive daily-set generation directly (DailySetsService.generateForDay) and
// assert idempotency themselves. Forced, like MAIL_MODE, so a surrounding
// shell export cannot re-enable background jobs mid-suite.
process.env.JOBS_ENABLED = "false";

// VAPID (M6 web push): a FIXED, test-only P-256 keypair so the integration
// suites exercise the configured path (PushService sends through a spied
// webpush.sendNotification — no network, ever). These keys are throwaway
// fixtures committed for determinism; production keys come from the operator
// (`npx web-push generate-vapid-keys`) and are never in this repo.
process.env.VAPID_SUBJECT = "mailto:test@bowerbird.test";
process.env.VAPID_PUBLIC_KEY =
  "BJ48oYXO6HCVYKaGZCarZhGMnSOcytw7D1OIlGKaXjcXbAPu7_s-Tc0p5psCpVopw3TcB9n566VI5Vo6KiwNFNc";
process.env.VAPID_PRIVATE_KEY = "tGRfMdGoDOhtz5gx6O1N-3Heus0WTYJpbXQ55Tljnuo";
