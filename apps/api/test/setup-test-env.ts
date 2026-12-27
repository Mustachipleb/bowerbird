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
