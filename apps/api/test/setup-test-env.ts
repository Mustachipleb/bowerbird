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
