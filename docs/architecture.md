# Bowerbird — Architecture & Build Plan

**Version:** 0.2 (M0 build notes recorded)
**Date:** 2026-12-26
**Status:** Build planning. Product requirements live in [`../bowerbird-spec.md`](../bowerbird-spec.md).

---

## 0. Build notes

### M0 (2026-12-26)

Decisions made while building M0 that refine this document:

1. **React Router v8** (not v7): v7 piloted framework mode; v8 is the current
   line (ESM-only, Node 22+, Vite 7+, React 19). Upgrading v7→v8 is declared
   non-breaking. Approved by the human during M0.
2. **NestJS 12 is ESM-only** (all `@nestjs/*` packages ship `type: module`).
   The API is therefore ESM, and — for consistency — `packages/contracts` is
   ESM too. Jest runs in ESM mode (`--experimental-vm-modules` + ts-jest
   `useESM`); the decided Jest/Vitest split is unchanged.
3. **TypeScript pinned to ~5.9**: `@typescript-eslint` supports `<6.1`; TS 7
   (npm latest) is not supported by the lint tooling yet. Revisit at M1.
4. **pnpm 12** via a Nix flake dev shell (`flake.nix`, toolchain pinned by
   `flake.lock`) and corepack in Docker/CI. Build scripts are gated by
   `allowBuilds`: only `esbuild` may run them; `@scarf/scarf` (swagger-ui-dist
   install-time analytics shim) and `@parcel/watcher` are explicitly denied —
   Bowerbird ships no telemetry, and jest does not need the native watcher.
5. **i18n: react-i18next** with bundled nl/fr/en catalogues (approved by the
   human during M0). Key-parity script: `apps/web/scripts/check-i18n-parity.mjs`
   (`pnpm i18n:check`, wired into CI).
6. **Styling: Tailwind CSS v4** via `@tailwindcss/vite` (approved by the human
   during M0), modular components. The headless component-library pick stays
   open for M1 (hand-off open question #2).
7. **Web runtime image** is `nginxinc/nginx-unprivileged:alpine` serving the
   static SPA build (non-root, SPA fallback, immutable hashed assets). Caddy
   remains the only TLS-terminating edge and proxies `/api/*` to NestJS.
8. **Zod validation**: Nest's built-in `ValidationPipe` requires
   class-validator, which this project deliberately does not use. M1 adds a
   Zod validation pipe per §4 conventions; M0 has no DTOs to validate.

### M1 (2026-12-26)

Decisions made while building M1 (identity) that refine this document:

1. **Account creation happens at magic-link consumption** (approved by the
   human during M1): invite redemption issues a single-use magic link, and
   the account is created when that link is consumed — bound to the inviter
   (a vouching record for trust & safety only, never shown publicly). The
   word "vouchers" in the §8 milestone line refers to the genesis codes the
   admin seed script can issue; the spec never uses the word.
2. **Passkeys are an optional add-on** (approved by the human during M1):
   magic link stays primary; passkey registration happens after account
   creation. SimpleWebAuthn with `attestationType: none`; the challenge
   store is in-memory with a TTL — fine for the single-instance beta,
   revisit when the API scales out.
3. **UI kit decided (open question #1, approved by the human during M1):**
   hand-rolled Tailwind components (`Button`/`Field` primitives) — no
   headless library. The M1 surface is small and the WCAG 2.2 AA wiring
   (`aria-invalid`, `aria-describedby`, `role=alert`) is explicit.
4. **Sessions**: opaque 256-bit tokens, SHA-256 hash at rest, delivered as
   an httpOnly `SameSite=Lax` cookie; a nightly housekeeping cron purges
   expired sessions and dead magic links.
5. **Magic-link hygiene**: tokens hashed at rest, 15-minute TTL, single use
   (transactional consumption with `FOR UPDATE` locks); every failure mode
   (expired, used, malformed) lands on one generic error page — no
   enumeration, and login-link requests are silent for unknown addresses.
   Hardened at P0-9 (2026-12-27): the emailed GET serves a confirmation
   page and consumes nothing (email scanners replay GETs); the POST
   consumes; an erased member's address fails cleanly onto the same quiet
   page instead of tripping the unique email key.
6. **Invite budget is a pure function** (spec §3.1):
   `available = min(cap, perMonth × whole months elapsed) − issued`,
   `paused → 0`. No behavioural input exists by construction, so the budget
   cannot be gamified. Codes: 16 chars from an alphabet excluding `I/L/O/U`,
   30-day validity, single use, shown once, never listed publicly.
7. **Validation**: per-route `ZodPipe` (§0 item 8 above, now realised) —
   no class-validator anywhere in the repo.
8. **Origin allow-list middleware**: CSRF defence-in-depth on top of the
   `SameSite=Lax` session cookie.
9. **Privacy posture baked into the schema**: secrets at rest are hashes;
   `users.deleted_at` marks GDPR erasure without breaking history;
   `intake_requests` structurally cannot carry a queue position (spec
   §3.1); `audit_log` records admin actions; no behavioural/metrics columns
   anywhere (spec §2.2).
10. **Email**: `MAIL_MODE=smtp|memory` (memory is refused in production at
    startup); localized nl/fr/en signup/login templates with no urgency
    bait (spec §2.3).
11. **Web app conventions**: TanStack Query with a single `["session"]`
    query (a clean 401 means `null` = signed out, so views branch on data
    instead of catching errors); relative `/api` paths — same-origin via
    Caddy in production and the Vite dev proxy in development; no emails
    in URLs; the check-email page is deliberately content-free.
12. **WebAuthn L4 surface**: `attestationObject`/`clientDataJSON` are
    read-only properties (the old getter methods were removed from the
    spec); the web code follows the current spec and guards against
    legacy-only implementations.
13. **Env hygiene**: empty optional strings normalize to `undefined`
    (compose passes unset variables through as `""`, which would otherwise
    mean empty SMTP auth and an empty WebAuthn rp id); production requires
    `DATABASE_URL` and `MAIL_MODE=smtp` — startup fails fast with a
    readable report otherwise.
14. **Test infrastructure**: `@nestjs/throttler` (CJS) `require()`s the
    ESM-only `@nestjs/common`/`core`, so both are pre-evaluated in a Jest
    `setupFiles` preload before the test graph is walked; `@nestjs/config`
    v12 validates env at *import* time, so test env is set via `setupFiles`
    too (`beforeAll` is too late). The integration suite runs against real
    Postgres (CI service container or `compose.dev.yml`), applies
    migrations and truncates — dev/test databases only.
15. **TypeScript stays at ~5.9** (M0 note 3): `@typescript-eslint` still
    does not support TS ≥ 6; revisit when it does.
16. **Age assurance (open question #3)**: M1 ships the 18+ attestation
    checkbox at every entry point (invite redemption, intake); the admin
    seed took until P0-9 (2026-12-27) to match — `--email` now requires
    an explicit `--age-confirmed` flag (a CLI has no checkbox), recorded
    in the audit_log entry. Clients send the actual checkbox state; only
    `true` validates, with a localized rejection (`errors.rules.`
    `ageAttestation`). The vendor decision stays open — the integration
    hook is the `ageConfirmed` field plus the auth module.

### M2 (2026-12-26)

Decisions made while building M2 (the bower) that refine this document:

1. **Scope (approved by the human, v3 final, 2026-12-26)**: the bower editor
   is six section cards — identity (gender + optional note + pronouns +
   attraction), looking-for (intent, relationship style, birth year, city,
   age range), story (bio), photos, dealbreakers (children / smoking / faith
   / politics / relationship style), and the questionnaire (18 curated value
   slugs, pick up to five, **never ranked** + the pace card). Attraction is a
   plain set of *women / men / nonbinary people* (all three = everyone) —
   **no orientation labels are collected**. There is **no completeness
   metric** anywhere: the bower is built up over weeks and nothing measures
   how "done" it is (spec §4.1).
2. **Photo storage (resolves open question #2)**: M2 stores photos on a local
   Docker volume; the S3/Hetzner driver is implemented and unit-tested and
   switched on via `STORAGE_DRIVER=local|s3` when a bucket exists. Keys are
   server-generated (`photos/<userId>/<uuid>.jpg` — never the client's
   filename); photos are owner-only in M2 (read + delete through the
   authenticated endpoint).
3. **Photo pipeline**: every upload is re-encoded with sharp — auto-orient →
   resize to ≤1600px longest edge → JPEG q82 (mozjpeg) — so **EXIF/GPS is
   stripped before storage** (proved on the bytes served back out of storage,
   in both the integration suite and the browser E2E). Accepted formats are
   sniffed from the bytes with sharp metadata (jpeg/png/webp), not the
   client's content-type; a 10 MB limit (multer's and the pipeline's share
   the `payload_too_large` code) and a six-photo cap (409 past it) bound the
   surface. The cap is enforced under an owner-row lock inside a transaction
   (the invite-issuance pattern), so concurrent uploads serialise instead of
   racing past the cap (audit F4); a lost upload's artifact is rolled back.
   Delete removes the artifact **before** the row and answers
   `storage_unavailable` (503, retry-safe — both drivers' delete is
   idempotent) when storage is down, so no half-deleted state exists;
   owner-only photo responses carry `Cache-Control: private, no-store`.
4. **One error envelope everywhere**: a global `ErrorEnvelopeFilter`
   (`@Catch()` with no argument, so non-`HttpException` throws — storage I/O,
   driver failures, defensive `throw new Error` — are covered too)
   normalises every non-2xx to `{code, message}`. Throw-site envelopes pass
   through; framework errors are mapped (413→`payload_too_large`,
   415→`unsupported_media_type`, 5xx→`internal_error`, unmapped 4xx→
   `request_failed`) and Nest's default `statusCode`/`error` fields dropped.
   This is what makes the contracts' "every error carries `{code,message}`"
   true even for multer/busboy/framework failures, which Nest transforms into
   `HttpException`s with its own shape. Field-level validation issues are
   serialised as stable machine codes plus primitive params
   (`{code, message, params}` — `fieldIssueSchema` in `packages/contracts`):
   the web translates them into nl/fr/en and never renders server text; the
   English `message` is a logs-only fallback (audit F2/F3).
5. **Binary responses**: Nest 12 JSON-serialises a returned `Buffer`
   (`{"type":"Buffer",…}`); photo bytes go back through `StreamableFile` with
   the stored content type.
6. **Profile semantics**: `profiles` is 1:1 with `users` and is created empty
   on first read. The editor saves **section-wise**: a `PUT` patch where
   `undefined` fields are untouched and `null` clears (attraction `null`
   normalises to `[]` — the column is `NOT NULL`). Dealbreakers replace the
   whole structured value; smoking `willingToQuit` is only accepted — and only
   sent by the UI — for the *occasional* habit (the server rejects it
   otherwise).
7. **Declaration data only**: birth **year** (never date of birth) and a
   coarse city — enough for mutual age-range matching, no precise location
   (spec §4.2 / §5 minimisation).
8. **Docker volume ownership**: a fresh named volume is root-owned while the
   API runs as `USER node`, so the first upload would hit `EACCES`; the API
   Dockerfile pre-creates `/data/photos` `chown node:node` before dropping
   privileges.
9. **Browser E2E**: a real Firefox (headless) suite driven over W3C/WebDriver
   (geckodriver) against the production Docker stack walks the whole bower
   flow — sign-in, all six sections, persistence across reload, photo resize
   + EXIF stripping on the served bytes, the six-photo cap, the conditional
   smoking follow-up, the questionnaire cap, and the fr/en surfaces (21
   checks). It was a local harness at M2 time; audit P0-8 (2026-12-27)
   grew it into the committed `apps/e2e` suite (built stack, seeded invite,
   SMTP sink, axe) — see §7.
10. **Structured redacted logging (audit F8, 2026-12-27)**: pino via
    `nestjs-pino` — JSON logs to stdout with request ids, `cookie`/
    `authorization`/`set-cookie` headers redacted; the level follows
    `NODE_ENV` (production `info`, development `debug`, test `silent`) with
    a `LOG_LEVEL` override, and the test suites force `silent`. Free text
    (exception messages and stacks, mailer failures) passes through
    `common/redact.ts`, which masks email addresses and secret URL params
    (`token`/`code`/`challengeId`/…); `MailService` never logs the
    recipient at all. Services keep the Nest Logger API (pino backs it).
    No external transport — stdout only, collected by the platform (the
    Sentry/GlitchTip choice stays open, §9.6). User ids in logs are the
    pseudonymous uuids, never emails; operator tooling (`db:seed`,
    `db:migrate`) writes to the terminal by design.

### M3 (2026-12-27)

Decisions made while building M3 (matching). The binding product decisions
live in `TODO.md` "Resolved questions & decisions" (do not re-ask); this
section records how the implementation realises them.

1. **Scope**: the full matching loop — daily introduction sets of 3–5 people
   (target 5, **never padded**: fewer eligible → show all available), one
   outgoing interest per member per Europe/Brussels calendar day ("yes" only —
   there is deliberately no "pass"), a 7-day pending TTL, silent mutual
   matches and neutral closures. No metrics, rankings, scores or bands on the
   wire: introductions carry *why bullets* — concrete shared declarations the
   member can verify (spec §2.2/§4.2 anti-gamification).
2. **Pure domain modules** (`apps/api/src/matching/domain/`): eligibility
   (mutual, declared-only conflicts — undeclared is unconstrained; the one
   exception is a declared age range rejecting a *known* birth year outside
   it; attraction mapping `woman→women`/`man→men`/`nonbinary→
   nonbinary_people`; intent + relationship-style matrices; the four
   dealbreakers; a shared language is required, undeclared languages fall
   back to the account locale), alignment (the formula below), fairness
   (the exposure scheduler) and interests (pending/expired/matched). All are
   pure functions — no DB — with deterministic property-style tests; the API
   layer resolves blocked/matched/interest sets and hands them over (the
   safety gate is a documented no-op until M5).
3. **Alignment formula** (exact and deterministic, `alignment.ts`):
   `sharedValuesCount = |values(viewer) ∩ values(candidate)|` (0..5) +
   `sharedIntent` (both declared AND equal — strict: `open_ended` vs
   `relationship` is *compatible* but not *shared*) + `sharedPaceCount`
   (pace dimensions both declared AND compatible — equal, or one side is the
   dimension's universal `depends`/`either`) (0..3). Band: ≥4 high, ≥2
   medium, else low. Bands bucket and randomise inside the scheduler — they
   never rank by popularity/engagement (no such input exists) and never
   cross the API boundary.
4. **Fair-exposure properties** (`fairness.ts`; each asserted in tests):
   under-shown first; new members (zero all-time introductions) prioritised;
   a candidate shown within the recently-shown window
   (`RECENTLY_SHOWN_WINDOW_DAYS` = 14, a contracts constant) is never
   re-shown while unseen eligible candidates exist; ties are shuffled with a
   deterministic PRNG (FNV-1a + mulberry32) seeded from day + viewer id;
   exposures and interest outcomes never boost a member (the only inputs are
   the introduction count, the last-shown day, the band and the seed); the
   scheduler never pads.
5. **Job runner** (`src/jobs/`): `PgBossService` — one boss per process,
   lazy start/stop, `JOBS_ENABLED` env gate (integration/e2e suites force
   `false` so no background scheduler can race assertions).
   `MatchingJobsService` registers the `matching.daily-sets` schedule at
   `0 4 * * *` with `tz: Europe/Brussels`. Two pg-boss 12 constraints cost
   real debugging and are now pinned by `matching-jobs.service.spec.ts`:
   **queue names** must match `/^[\w.\-/]+$/` (colons are rejected — hence
   the dot), and the **queue row must exist before `schedule()`** (the
   `schedule` table's name is a foreign key onto `queue.name`) — `work()`
   does *not* create a queue, so registration is `createQueue()`
   (idempotent: `ON CONFLICT DO NOTHING`) → `work()` → `schedule()`. The
   test suites force `JOBS_ENABLED=false`, so only the browser e2e stack,
   which runs with jobs on, exercises this path. Operator script:
   `node dist/scripts/generate-daily-sets.js [--day YYYY-MM-DD]` —
   re-runs are always safe.
6. **Idempotent generation** (`DailySetsService`): a member that already has
   a set for the day is never recomputed (what was shown stays shown); the
   unique viewer+candidate+day index rejects concurrent duplicates; the
   exposure ledger *is* the `daily_introductions` table (no separate counter
   to drift). `GET today` generates on demand when the job has not run yet —
   the resolved "safe idempotent fallback" decision. Reads drop ghost cards
   (candidates erased after generation) and return only privacy-floor
   candidate views.
7. **Interest rounds** (`InterestsService`): one transaction — a pair
   advisory xact lock (`pg_advisory_xact_lock(hashtext(…))`) makes concurrent
   reciprocal "yes" exact; preconditions (recipient exists + active, in the
   sender's current daily set, not matched, no earlier interest); the unique
   from+day index is the hard one-per-day guarantee (23505 → 409); a
   reciprocal pending yes forms the match (ordered pair, both rows linked).
   Every envelope is generic: `201 {accepted:true}` is identical whether or
   not the recipient reciprocated; "unknown member" and "not in your set"
   share one 404 `not_found` (no account enumeration). Closure is derived
   at read time from the newest interest row — pending while unexpired,
   resolved (matched/closed) after — so **no expiry job ever mutates rows**.
   Receiving an interest never boosts exposure or fairness ordering
   (structurally: the scheduler's inputs are declarations + exposure + band
   + seed only).
8. **Photos — owner-only lifted safely**: candidate views reference photo
   ids; bytes are served through `GET /api/photos/:id` to the owner (active
   account), to a member whose *today's* set includes the owner, or to an
   active match; "not allowed" and "no such photo" share one 404 envelope
   (no existence leakage); management routes stay owner-only; responses keep
   `Cache-Control: private, no-store` (the M2 posture).
9. **Contracts** (`packages/contracts/src/matching.ts`):
   `introductionCandidateSchema` (the privacy floor — the only shape the API
   may send about another member: no email, no dealbreakers, no raw
   questionnaire values, no counts), `whyBulletSchema` (stable keys +
   primitive params — never a score or band), `dailySetSchema`,
   `interestRequestSchema`/`interestAcceptedSchema`, `matchSchema` (with
   `status` so M4/M5 can close a match without a migration) and
   `historyEntrySchema`; shared constants `DAILY_SET_SIZE_MIN/MAX/DEFAULT`,
   `INTEREST_TTL_DAYS`, `RECENTLY_SHOWN_WINDOW_DAYS`. The web parses every
   response client-side with the same Zod schemas (hand-written typed fetch
   layer — decision §9.7).
10. **Web** (`/:lang/introductions`): one card per candidate — privacy-floor
    facts (photo through the authenticated route; city / birth year /
    languages / pronouns / bio; no gender display, redundant with pronouns)
    + localized why bullets (`key` + `params` → nl/fr/en, reusing the bower
    catalogues so a bullet always says exactly what the candidate declared)
    + the day's single yes per card (positionally-named accessible label,
    never a rank). States: loading / error / empty pool (kind copy, no FOMO)
    / spent (neutral banner + disabled cards) / pending (expiry date) /
    closure (matched or "no match this round" — neutral, never who declined)
    / matched (match list until M4 conversations build on it). Account-page
    CTA. Accessibility: axe-core in the web component tests (happy-dom) and
    the committed browser suite's axe gate extended to the new route.

### M4 (2026-12-27)

Decisions made while building M4 (conversation). The binding product
decisions live in `TODO.md` "Resolved questions & decisions" (do not
re-ask); this section records how the implementation realises them.

1. **Scope**: one conversation per match, opened automatically when the
   match forms; a deterministic shared-prompt opener; plain-text messages
   with a length cap; the one-tap graceful close; gentle archiving after
   30 days of dormancy; a 180-day retention purge; opt-in notifications
   (default **off**). The anti-gamification rules are structural, not
   policy: the protocol has **no read receipts, no online status, no
   typing indicators, no message previews or counts** — not a field that
   could carry them (the contracts strip unknown keys, so even a buggy
   service cannot attach them).
2. **Auto-open + lazy ensure** (`ConversationsService`): `openForMatch`
   runs *inside* the interest transaction (unique `match_id` +
   on-conflict-do-nothing — a match never exists without its conversation
   and never gets two); lazy ensure-on-read covers matches that predate
   M4.
3. **Shared prompt** (`conversations/domain/prompt.ts`): pure and
   deterministic, reusing the matching alignment computation (the same
   inputs as the why bullets): shared intent → shared values → shared
   language (locale fallback counts) → `null`. The opener never invents a
   declaration; the web localizes `key` + `params` through the bower
   catalogues, exactly like the introduction bullets.
4. **Endpoints** (`/api/me/conversations…`): list (`?status=` filter),
   detail, thread (oldest first), send (trimmed, 1–2000 chars;
   closed/archived → one neutral 409), one-tap close (no body, neutral
   for both, no "who closed" field on the wire or in the record),
   restore. Ownership failures share one 404 envelope — the
   no-enumeration posture of photos/interests.
5. **Retention jobs** (pg-boss, the M3 registration lifecycle —
   `createQueue()` → `work()` → `schedule()`, dot names, pinned by
   `conversation-jobs.service.spec.ts`): `conversations.archive` (daily
   04:30 Europe/Brussels — 30-day dormancy, **no nag notification**) and
   `conversations.purge` (05:00 — 180-day retention, messages cascade).
   The windows are contracts constants
   (`CONVERSATION_ARCHIVE_AFTER_DAYS` 30, `CONVERSATION_RETENTION_DAYS`
   180); the published schedule lives in `docs/retention.md` (M5), which
    reviews the window.
6. **Member-directory extraction** (`MembersModule`): `loadDeclarations`/
   `loadCandidateViews` moved out of the matching services into one leaf
   module — a single privacy floor for introductions, matches and
   conversations, with no module cycle (matching → conversations →
   members).
7. **Notifications** (opt-in only, default off, per event type):
   `MailService.sendNotification` + nl/fr/en templates. Exactly two event
   kinds exist in the code — `newMatch` and `newMessage` — so the template
   table *cannot* carry a "liked you" or re-engagement kind. Emails never
   quote a message body or a name and always say how to turn notifications
   off; every failure is logged (redacted) and swallowed — a match or a
   send never fails on email. The account page carries the two toggles.
   **Quiet hours** (character pass P6-8, 2026-12-28): a third per-member
   flag (`quiet_hours_enabled`, default off) holds these two courtesy
   events between 22:00 and 08:00 Europe/Brussels — held notifications go
   to the pg-boss one-shot queue `notifications.deliver` (`send` with
   `startAfter` = the window end) and are re-checked at delivery time
   (opt-in and flag re-read; a still-open window moves the hold). Auth/
   security mail (magic links, passkey notices) never consults the window
   — the queue payload type only exists for the two courtesy kinds
   (`notification-queue.ts`), and an integration test proves the magic
   link is delivered immediately with quiet hours on. The GDPR export
   carries the flag.
8. **Web** (`/:lang/conversations`, `/archived`, `/:id`): a quiet list
   (closed endings show inline as a state, never a deletion; the archive
   is explained as cleanup, not punishment), the thread (opener banner,
   messages, composer, two-step inline close confirm — a stray tap can't
   end a conversation — and one-tap restore), polling only (10 s while
   active). Account page: conversations CTA + `NotificationSettings`
   (exactly two toggles). Matched introduction entries link to their
   conversation. fr stays formal ("vous"). Accessibility: component axe
   (list/thread/settings) + the browser suite's axe gate extended to
   `/nl/conversations`.

### M5 (2026-12-27)

Trust & safety (spec §3/§5, DSA) + data rights. The binding model lives in
`docs/safety.md` (blocks/reports/moderation/appeals/audit) and the retention
schedule in `docs/retention.md`; this section records the architecture.

1. **Blocking = bilateral hiding** (`SafetyService` + the eligibility/
   interest/message gates): the pair disappears from each other's world in
   every direction, the block itself is **never revealed** (no "blocked you"
   state exists in the protocol, so nothing can leak), and any existing
   conversation closes with the SAME neutral template (no blame variant).
   Blocks are idempotent both ways; audit entries carry no reason (blocks
   require none) and idempotent re-blocks write nothing.
2. **Reports = notice-and-action** (DSA Art. 16, `ReportsService`): the row
   is internal — the reported member never sees it, the reporter's identity
   never crosses, no public counts exist anywhere (spec §2.2). Filing is
   hard rate-limited (5/hour per member via `UserThrottlerGuard`); members
   see only their OWN reports (status + statement of reason).
3. **Moderation** (`ModerationService` + `AdminGuard`): the queue is the
   only shape carrying both member ids; actions are dismiss / warning /
   suspension / ban (statement of reason server-enforced for the
   member-affecting ones — DSA Art. 17 — stored on the report and shown to
   the affected member via `/me/moderation-notices`) + pause/resume invites
   (user-level budget toggles that never resolve a report, so they may
   repeat). Suspension/ban sets the marker AND deletes session rows;
   `validateToken` also refuses suspended/banned users. One report-closing
   action per report (409 after).
4. **Appeals & complaints** (DSA Art. 20): one table, two kinds — an
   `appeal` against a resolution on the member's OWN report (one per report)
   and a `complaint` about the service. Every resolution is
   upheld/rejected **with a statement of reason**; an upheld/rejected
   report-appeal syncs the report's fast-path status. The in-app complaint
   flow IS the single point of contact — no third party, no other queue.
5. **Transparency** (DSA Art. 15 / spec §5): `GET /api/transparency` is
   public and aggregate-only (calendar-year volume/outcomes/response times +
   the declared gender-balance share); the contract shape has no field that
   could carry per-member data. The web renders it at `/:lang/transparency`.
6. **Audit** (`audit_log`): append-only, complete list in `docs/safety.md`
   §7 — member-side and admin-side actions, actor, target, payload
   (including the statement where one exists). No update/delete path exists
   in the application layer.
7. **Data rights** (`ExportModule`, TODO P3-4): `GET /api/me/export` assembles
   the contracts' `exportSchema` — everything the product holds about the
   member (photo bytes included, passkeys WITHOUT secrets, counterparts
   behind the SAME privacy floor, ghost rule) — rate-limited 3/hour.
   `DELETE /api/me` erases: artifacts deleted storage-first (a storage
   outage aborts retry-safely, nothing commits), sessions/passkeys/magic
   links/prefs/interests/history removed, invite references nulled, profile
   deleted, email anonymised to `erased:<userId>@erased.invalid` — which
   RELEASES the address (re-registration works; the earlier revive-vs-new
   question is settled: **anonymise + new account**, the soft-deleted marker
   keeps referential history). Safety records (reports, appeals, audit) are
   retained anonymised (GDPR Art. 17(3)(e)).
8. **Retention** (`docs/retention.md` — the published schedule): secret
   material expires nightly (housekeeping); intake submissions get a hard
   12-month ceiling (`purge-stale-intake`); conversation archive/purge runs
   through pg-boss (M4); the member-driven erasure above. Every mechanism is
   code, named in the doc.

### M6 (2026-12-27)

Launch readiness (TODO P4). Decisions recorded as they land.

1. **Installable PWA (TODO P4-1)** — `vite-plugin-pwa` (Workbox) in
   `apps/web/vite.config.ts`:
   - **Precache = build artefacts only** (hashed JS/CSS, the SPA shell, the
     committed brand icons). There is deliberately **no `runtimeCaching`**,
     so every `/api/*` response — sessions, profiles, introductions,
     messages, photos — goes straight to the network and is never stored by
     the app shell; the navigation fallback additionally denylists `/api` so
     the shell is never served for an API navigation. The browser suite
     asserts both the built `sw.js` (no `/api` precache entry, denylist
     present) and the live **Cache API after real API traffic** (zero `/api`
     entries) — the privacy guarantee, tested.
   - **Manifest**: brand name + icons (192/512/maskable, generated
     dependency-free by `apps/web/scripts/generate-icons.mjs` and
     committed) + `theme_color`/`background_color` + `start_url: "/"` (the
     locale-redirect route — an install never lands on a stale deep link) +
     `display: standalone`. **No `description`/`lang`**: a static manifest
     cannot be localised and every user-facing string must exist in nl/fr/en
     — so the manifest carries no prose at all (decision; the install
     dialog shows the brand + page title instead). The link is declared via
     the root route's `links` export, not the plugin's HTML injection —
     React Router regenerates the SPA shell after Vite's transform hooks.
   - **Updates are respectful**: `registerType: prompt` semantics,
     hand-rolled in `app/lib/pwa.ts` (no `workbox-window` dependency): a
     waiting worker surfaces ONE quiet banner (`UpdatePrompt`); nothing
     reloads until the member presses the button (SKIP_WAITING → one
     reload). Dismissing keeps the current version. Registration is inert
     outside production builds (dev/test never touch `navigator.serviceWorker`).
   - **Serving**: nginx sends `Cache-Control: no-cache` for `sw.js` +
     `manifest.webmanifest` (a stale SW pins the app to an old version),
     short-cache for icons, immutable for hashed assets (existing rule).
   - Offline behaviour: the shell loads from the precache; every API call is
     network-only, so an offline session shows the app's normal error
     states — **no stale data is ever presented** (the deliberate posture).

2. **Web push (TODO P4-2)** — NestJS `PushModule` + `web-push`, a second
   channel for the M4 notification preferences (same two opt-in events,
   default off):
   - **Payloads are neutral by construction** (`push-templates.ts`):
     `{title, body, url}` — a localised hint with no message content and no
     names, because lock screens are shared surfaces. The worker
     (`app/sw.js`) renders them verbatim and stores nothing.
   - **Visible-only**: every subscription is created client-side with
     `userVisibleOnly: true`; silent pushes do not exist in this product.
   - **Fail-safe VAPID**: without all three env values
     (`VAPID_SUBJECT`/`VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY`) the service is
     inert and `/api/push/public-key` reports `null` — the client then shows
     no push toggle at all (no key, no nagging). The dev stack ships no keys
     on purpose; production keys are operator-generated (README).
   - **Transport seam** (`push-transport.ts`): a `PUSH_TRANSPORT` token +
     injectable `PushTransport` (default wraps `web-push`) — integration
     tests override the provider with a fake; no network in tests. (Note:
     `web-push` v4 is pure ESM with named exports only; a default import
     would have been a latent production bug — caught by the seam.)
   - **Subscriptions are per-device metadata**: endpoint + keys +
     createdAt; the data export lists endpoints (never keys — same posture
     as passkeys); erasure deletes them; a dead endpoint (404/410) is
     deleted on the next failed send; capped at 40 subscriptions per member.
   - **Build note (found while wiring P4-2)**: React Router writes
     `index.html` only *after* every plugin's `closeBundle` (its `buildApp`
     prerender hook), so a build-dir glob can never see the SPA shell — and
     `createHandlerBoundToURL` throws for URLs outside the precache
     manifest, which silently dropped the navigation route (true for the
     original generateSW build too). Fix: `injectManifest
     .additionalManifestEntries` pins `/index.html` with a per-build
     revision; the SW source moved to `app/sw.js` (injectManifest, plain JS,
     `rollupFormat: "iife"` for classic registration). The browser suite
     asserts the shell is precached.
    - **Build note (found while self-hosting the display font, redesign
     Phase 1)**: vite-plugin-pwa reads precache glob options from the
     `workbox` section only in generateSW mode — in injectManifest mode the
     `workbox.globDirectory`/`globPatterns` were silently ignored and
     workbox fell back to its default patterns (`js,css,html,png,svg,jpg,jpeg`
     — no `woff2`). Every existing artefact happened to match the defaults,
     so the bug was latent until the first committed woff2 subset: the
     fonts copied to `build/client/fonts/` but never entered the precache
     manifest. Fix: the glob options now live under `injectManifest`
     (`apps/web/vite.config.ts`); the build log and the generated `sw.js`
     are the proof (the manifest lists both woff2 files). Rule of thumb:
     whatever you add to `public/` that must survive offline must match a
     pattern in the `injectManifest` section.

3. **Funding & Promises / safety / community-guidelines pages (TODO
   P4-3)** — three public routes (`/funding`, `/safety`,
   `/guidelines`, under the `:lang` layout, no session), linked from a
   shared `PublicFooter` (landing + the new pages; the pre-existing
   transparency page keeps its own footer):
   - **Funding & Promises** (spec §8/§8.1/§8.2): structure (vzw/ASBL,
     member-vote conversion clause), current funding (founding team +
     donations), the §7 anti-patterns as explicit promises, the monthly
     financials commitment, the §8.1 dues process + guarantees, and the
     donation policy. **No payment integration** (resolved decision: the
     page + policy are live, the rails + consumer-law review are [HUMAN]
     later). The monthly figures are an honest **"to be published"
     placeholder** — no fabricated costs/runway, no legal-compliance claims.
   - **Safety & Support** (spec §4.6/§6): the structural safety model as
     built, safe-meeting guidance, help channels. The only external number
     cited is **112** (real pan-European emergency line) — no invented
     helplines/URLs; the external-resources list is an honest "being built
     out" note.
   - **Community Guidelines** (spec §6): the principles the machinery
     already enforces, plus a **honest co-creation status** (founding-team
     draft, to be co-created per language community once the
     member-governed structure exists — no fabricated member involvement).
   - All strings live in nl/fr/en (`footer`/`funding`/`safetyResources`/
     `guidelines` sections; i18n parity 541×3); component tests
     (`test/public-pages.test.tsx`) assert nl/fr/en rendering, no raw
     keys, the honest placeholders, and axe-clean markup.

4. **DPIA inputs, Art. 30 record, launch checklist (TODO P4-4)** — three
   docs, grounded in the implemented data model, linked from the README:
   - `docs/dpia.md` — DPIA **inputs** for legal review (processing
     activities, special-category data — gender/orientation/faith/politics —
     lawful bases, minimisation, retention, EU hosting, processors, risks &
     mitigations). **No DPIA conclusion or compliance sign-off asserted**;
     the DPO Art. 37 question and the sign-off are **[HUMAN]**.
   - `docs/records-of-processing.md` — the GDPR **Art. 30** record of
     processing activities (per-activity purpose/data/basis/retention/
     recipients/transfers), grounded in `db/schema.ts` + retention.md.
   - `docs/launch-checklist.md` — the operational + legal launch checklist
     (statutes/governance, DPO/DPIA, DSA DSC/VRM, consumer-law review before
     dues, retention, breach/72h + DSR runbooks, single point of contact);
     **[HUMAN]** sign-offs marked, nothing fabricated.
   All three are inputs/reviews for counsel — they deliberately do **not**
   claim legal compliance.

5. **Backups + restore drill (TODO P4-5)** — `deploy/backup/`:
   - `backup.sh` — `pg_dump -Fc` of the database + tarball of the
     `photos-data` volume into one timestamped dir (manifest with row
     counts + sha256 checksums); the dump/archive are **verified**
     (`pg_restore --list` / `tar -tzf`) before the run is called OK.
     Env-var driven, no secrets; fails loudly (`set -euo pipefail`).
   - `restore.sh` — `pg_restore --clean --if-exists --no-owner
     --exit-on-error` + photos extract, with explicit confirmation
     (TTY prompt or `--yes`).
   - `restore-drill.sh` — the acceptance test: against the **dev**
     Postgres it seeds if empty, backs up, restores into a throwaway
     `bowerbird_drill` database, then verifies three ways — row counts
     match the source, **the app reads the restored data** through its
     own drizzle client (`apps/api/src/scripts/verify-restore.ts` queries
     all 19 schema tables), and photo bytes are sha256-identical after
     the round-trip — then drops the drill DB. Guards refuse the
     production container and production-ish drill names.
   - `deploy/backup/README.md` — cron + systemd examples, restic off-site
     (env placeholders; credentials **[HUMAN]**, never committed), RPO
     (≤ 24h daily, hot dump) / RTO (minutes) with an honest
     dev-scale-measurement caveat, operator secret setup **[HUMAN]**.
   - Dev nuance (documented): the DB↔disk join is a production check
     (`verify-restore --photos-dir`); in dev the integration/e2e suites
     create photo rows whose files live outside the backup volume, so the
     drill verifies the byte round-trip instead. `backups/` gitignored.
6. **Final hardening & launch-readiness checks (TODO P4-6)** — the M6
   close-out pass:
   - **CSP + headers:** the Content-Security-Policy carries per-build
     script hashes of the SPA's inline React Router bootstrap scripts, so
     it is generated at build time (`apps/web/scripts/csp.mjs` → nginx
     snippet `/etc/nginx/csp.conf`, included for the HTML shell; hashes
     single-quoted per CSP3 — the unquoted form was caught by the browser
     suite: every inline script gets blocked as a nonsensical host source).
     Caddy adds `X-Frame-Options: DENY` + a `Permissions-Policy` that
     disables camera/mic/geolocation/payment/topics (none exist in the
     product); the API's magic-link landing keeps its own strict per-page
     CSP meta tag — the only addition being `font-src 'self'` for the
     self-hosted Newsreader subsets the page ships with the API, so its
     serif display face never depends on system fonts (design.md §3.7).
   - **Reviewed, unchanged by design:** session cookie
     (`httpOnly` + `SameSite=Lax` + `Secure` in production), rate limits
     (global 120/min + session-aware `UserThrottlerGuard` + per-route
     limits: export/delete 3/h, reports 5/h, intake 10/h, auth 30/h), and
     photo/API cache headers — every API response stays `private,
     no-store` (photos are access-controlled bytes; caching them is not
     worth the staleness risk at launch scale).
   - **`pnpm audit` triage:** one critical (`pnpm` itself, the dev
     toolchain) → bumped to 12.10.0 (`packageManager` + both Dockerfiles;
     `pmOnFail: ignore` keeps restricted runtimes like WebContainers
     working). The moderate advisories (esbuild 0.18 via drizzle-kit's
     deprecated `@esbuild-kit` loader; minimatch/glob via workbox-build +
     jest tooling) are build/test-time only — the production dependency
     graph is clean (`pnpm audit --prod` shows only the tooling itself).
   - **No analytics/tracking/external processors:** verified by source
     scan (no SDKs, no external resource loads — everything same-origin);
     the processor list stays the documented one (`docs/dpia.md` §7).
   - **Accessibility:** axe in the browser suite extended to **15 pages**
     (+ funding/safety/guidelines; 32 → 35 checks); `docs/accessibility.md`
     carries the honest WCAG 2.2 AA checklist (automated coverage vs the
     manual pass; no conformance claim).

---

## 1. Decisions at a glance

| Area | Decision |
|---|---|
| Language | TypeScript everywhere, strict mode (pinned ~5.9 — see §0.3) |
| Frontend | **React Router v8 (framework mode)** + Vite, SPA mode, mobile-first |
| Backend | **NestJS** (REST + OpenAPI), modular by domain |
| Database | **PostgreSQL 17** + Drizzle ORM + drizzle-kit migrations |
| Jobs | pg-boss (Postgres-backed) + `@nestjs/schedule` |
| Auth | Session cookies; email magic link + passkeys (SimpleWebAuthn); no passwords, no OAuth initially |
| Realtime | Polling/SSE first; NestJS WebSocket gateway only if needed |
| i18n | nl / fr / en from day one, `/nl` `/fr` `/en` route prefixes; react-i18next with bundled catalogues (§0.5) |
| Styling | Tailwind CSS v4 via `@tailwindcss/vite`, modular components (§0.6) |
| Delivery | Installable **PWA** (vite-plugin-pwa / Workbox); Capacitor wrap later if app stores are wanted |
| Hosting | Self-hosted EU VPS (Hetzner or Scaleway), Docker Compose + Caddy |
| Registry | GitHub Actions → `ghcr.io` → VPS pulls immutable image tags |
| Storage | Hetzner Object Storage (EU), S3-compatible; EXIF/GPS stripped on upload |
| Email | Brevo or Mailjet (French, EU DPA) via SMTP |
| Push | Web Push (VAPID) from NestJS; opt-in only, no engagement notifications |
| Donations | Stripe Checkout + webhook (no gating of features) |
| Observability | Sentry EU region (or self-hosted GlitchTip), Uptime Kuma, pino structured logs with redaction |
| Analytics | None by default; optionally self-hosted Umami. No engagement dashboards |
| Tests | Jest (API, ESM mode — §0.2), Vitest (web), Playwright (E2E) |
| Monorepo tooling | pnpm 12 (Nix dev shell + corepack), `allowBuilds` gating (§0.4) |

---

## 2. Repository layout

pnpm workspaces monorepo — no Turborepo needed at this scale.

```
bowerbird/
├── apps/
│   ├── web/                  # React Router v7 framework mode, Vite, PWA
│   ├── api/                  # NestJS
│   └── e2e/                  # committed browser E2E + axe suite (Firefox/geckodriver)
├── packages/
│   ├── contracts/            # Zod schemas + shared types (wire contract for API and web)
│   └── config/               # shared tsconfig, eslint, prettier presets
├── deploy/
│   ├── compose.yml           # production stack
│   ├── compose.dev.yml       # local Postgres + Mailpit
│   ├── Caddyfile             # TLS edge: /api/* → api, /* → web
│   ├── nginx.conf            # static SPA server inside the web image
│   ├── .env.example
│   └── backup/               # backup/restore scripts + drill + README (M6)
├── docs/
│   ├── architecture.md   # this document
│   ├── safety.md         # the trust & safety model (M5)
│   ├── retention.md      # the published retention schedule (M5)
│   ├── dpia.md           # DPIA inputs for legal review (M6)
│   ├── records-of-processing.md  # GDPR Art. 30 record (M6)
│   ├── launch-checklist.md       # operational + legal launch checklist (M6)
│   ├── accessibility.md          # WCAG 2.2 AA checklist (M6)
│   └── screenshots/              # agent-captured happy-flow screenshots + manifest (tour)
├── .github/workflows/        # ci.yml, release.yml, deploy.yml
├── bowerbird-spec.md
├── HANDOFF.md
├── flake.nix                 # nix dev shell: Node 24 + pnpm 12
├── package.json
└── pnpm-workspace.yaml
```

---

## 3. Frontend (`apps/web`)

- **React Router v8 framework mode**, Vite, TypeScript strict (§0.1).
- **SPA mode** (`ssr: false`) for the authenticated app: no Node server needed in production, the web image (nginx-unprivileged, §0.7) serves the built assets behind Caddy. Framework features (routes config, loaders/actions, code splitting) remain; public pages (landing, guidelines, Funding & Promises) can be prerendered. SSR can be enabled later if ever needed. Note: in SPA mode only the root route may carry a loader — locale handling is client-side for now.
- **PWA:** `vite-plugin-pwa` + Workbox (injectManifest, `app/sw.js`); installable, mobile-first layout; Web Push via VAPID — opt-in, neutral payloads, fail-safe when keys are unset (iOS 16.4+ requires an installed PWA). Delivered in M6 (§0 M6.1/M6.2).
- **i18n:** `/nl` `/fr` `/en` URL prefixes, language negotiation, translated emails server-side too. **react-i18next** with bundled catalogues in-repo (`app/i18n/locales/{nl,fr,en}/common.json`); CI checks key parity across the three languages (`pnpm i18n:check`, §0.5).
- **Styling:** Tailwind CSS v4 via `@tailwindcss/vite` (§0.6); accessible headless components; target WCAG 2.2 AA. Component-library pick at M1.
- **API client:** a hand-written, fully typed `fetch` layer (`app/lib/api.ts`) over the `packages/contracts` Zod schemas — the same schemas the API validates requests with (ZodPipe) and the web parses responses with, so wire types have one source of truth and there is no codegen step. The OpenAPI 3 document is still generated from NestJS and served (`/api/docs`, `/api/docs-json`) for operators and external inspection. Decision recorded in §9.7.
- **State/data:** server state via TanStack Query; forms with React Router actions + Zod validation from `packages/contracts`. One shared `["session"]` query (`sessionQueryFn`: the API's clean 401 → `null` = signed out; only transport/server failures propagate) feeds the `RequireSession` guard on signed-in routes — it separates signed-out from a failed check (localized error + retry, never a redirect on network failure) — and `clearUserScopedQueries` drops the member's cached queries on sign-out and passkey identity change, so one member's profile/photos can never be served to the next person on the same tab (audit F5).

---

## 4. Backend (`apps/api`)

NestJS 12 — **ESM-only** since v12 (§0.2) — modular by domain. Modules map to spec areas:

| Module | Responsibility |
|---|---|
| `auth` | Magic-link login, passkey registration/login, sessions (Postgres-backed), rate limiting |
| `invites` | Invite codes, voucher tracking, budgets, curated intake interest form |
| `profiles` | Bower sections, identity/pronouns/orientation, photos, location (coarse) |
| `questionnaire` | Values, structured dealbreakers, pace card |
| `matching` | Eligibility filters, alignment bands, fair-exposure scheduler, daily sets, one-interest-per-day, match/silence |
| `messaging` | Scaffolded conversations, graceful close, dormant archiving |
| `notifications` | Email + web push; opt-in, minimal, user-controlled |
| `moderation` | Reports, blocks, moderation queue, audit log, transparency data |
| `admin` | Role-based internal area, DSA records (statements of reason) |
| `donations` | Stripe Checkout + webhook |
| `compliance` | Export/delete jobs, retention schedule, records of processing |

**Conventions**
- REST + `@nestjs/swagger` → OpenAPI 3 document; DTOs validated with Zod via a shared pipe (M1 — Nest's built-in `ValidationPipe` needs class-validator, which we deliberately do not use; see §0.8).
- **Auth:** httpOnly `Secure` `SameSite=Lax` session cookie (same-origin through Caddy). Email magic link + WebAuthn passkeys via SimpleWebAuthn. No passwords to leak, no OAuth data grab. CSRF protection + `@nestjs/throttler` rate limits. Magic links are scanner-safe (audit P0-9): the emailed **GET** serves a localized, no-JS confirmation page and consumes nothing; the **POST** (the form) consumes the token, creates the session and redirects — email scanners/prefetchers replaying GETs can neither burn a link nor create an account. An erased member's address fails cleanly onto the same quiet error page (never a unique-constraint 500) while the log carries the pseudonymous id only — settled at M5: erasure anonymises the address (`erased:<userId>@erased.invalid`), which releases it, so re-registration creates a fresh account (§0 M5 note 7).
- **Matching engine** is a pure, deterministic domain layer (seeded RNG) — unit-testable fairness properties (every eligible member shown within the expected window; no positive feedback loop). Daily-set generation runs as a **pg-boss** scheduled job; `@nestjs/schedule` for housekeeping (archiving, retention).
- **Realtime:** start with polling or SSE (`@Sse()`). No presence, no read receipts by design — no need for WebSockets at beta scale.
- **Uploads:** image processed with `sharp` (re-encode, **strip EXIF/GPS**), stored in Hetzner Object Storage; short-lived signed URLs for member-visible photos.
- **Jobs queue:** pg-boss for durable work (daily sets, email, export/delete, moderation expiry). No Redis needed.
- **Logging:** pino structured JSON via `nestjs-pino` with request ids; `cookie`/`authorization`/`set-cookie` headers and free-text emails/secret URL params redacted (architecture §0 M2.10); level per `NODE_ENV` or `LOG_LEVEL`, stdout only — no external transport.
- **Cache hygiene:** one global middleware answers every API response `Cache-Control: private, no-store` (audit F4/P0-9) — shared caches and proxies never retain session data, profiles, photo bytes or auth redirects.
- **Audit log:** append-only table for moderation and admin actions (DSA transparency reporting).

---

## 5. Data & privacy posture

- **EU-only** compute and storage: VPS + object storage in Germany/Finland (Hetzner) or France (Scaleway); no US subprocessors for core data.
- **Minimisation:** no precise geolocation (self-declared city only); EXIF stripped; no ad/analytics SDKs; no behavioural profiling for matching (spec §4.2).
- **Rights by design:** export and delete flows built from the first schema — not bolted on.
- **Retention:** published schedule; automated retention jobs; archived conversations purged on schedule.
- **Age assurance:** none for now — product decision 2026-12-26 (current
  systems too susceptible to misuse and security concerns; §9.3). 18+ is
  enforced by self-declared attestation plus community enforcement. If a
  vendor is ever adopted: third-party, processor contract, no document
  retention.
- **Backups:** nightly `pg_dump` + restic to Hetzner Storage Box; restore tested on a schedule.

---

## 6. Infrastructure & deployment

**Single VPS, Docker Compose, Caddy** (Caddy terminates TLS and routes: `/api/*` → NestJS, everything else → the `web` container, an nginx-unprivileged static server for the React Router SPA + PWA build; §0.7):

```
Internet ─► Caddy :80/:443
              ├─ /        → web container (nginx-unprivileged, static SPA build)
              └─ /api/*   → NestJS api
Postgres 17: internal Docker network only, no public port
Hetzner Object Storage: photos (S3-compatible, EU)
```

- **Host:** Hetzner Cloud (Germany/Finland) or Scaleway (France). Beta-scale cost roughly **€15–40/month**.
- **Images:** built in GitHub Actions, pushed to **`ghcr.io/<org>/bowerbird-web`** and **`ghcr.io/<org>/bowerbird-api`**; tagged with `sha-<short>` (immutable) and `latest`. Compose pins the sha tag.
- **CI (`ci.yml`, PRs):** pnpm install → lint → typecheck → unit tests → i18n key-parity check → build → Docker build smoke.
- **Release (`release.yml`, main):** rebuild → push images to ghcr.
- **Deploy (`deploy.yml`):** SSH (restricted deploy user/key) → `docker compose pull` → run migrations (`drizzle-kit migrate`) as a one-shot job → `docker compose up -d`; GitHub Environment protection for production if wanted.
- **Secrets:** GitHub Environment secrets for CI; a `600`-mode `.env` on the server for runtime secrets.
- **Local dev:** `compose.dev.yml` provides Postgres + Mailpit (email catcher); everything else runs on the host with pnpm.

---

## 7. Testing & quality gates

- **Matching/fairness:** property-style unit tests on deterministic scheduler output.
- **API:** Jest unit + integration tests against a containerised Postgres;
  routing/OpenAPI e2e (`test:e2e` per app). Every destructive test setup goes
  through `src/config/test-db-guard.ts` (unit-tested; refuses any database
  whose name is not an obvious test/dev name) — `prepareDatabase` calls it.
- **Web:** Vitest for components/logic; the **committed browser suite**
  (`apps/e2e`, `pnpm test:e2e`) runs the real product in real Firefox over
  W3C/WebDriver (geckodriver) — invite → magic link → account → bower
  (six sections with save/reload/API verification, photo resize + EXIF-strip
  proof on the served bytes, the six-photo cap, the conditional smoking
  follow-up, the questionnaire cap, fr/en surfaces) → daily introductions
  (the account CTA, the settled daily set, no raw keys, no percentage) →
  PWA (built manifest + SW, live registration in Firefox, and the Cache-API
  proof that no `/api` response is ever stored, and the push public-key
  fail-safe endpoint) — 35 checks, CI job
  `browser-e2e`. Not Playwright: the development machines
  are NixOS, where Playwright's downloaded browsers cannot run (stub loader
  refuses generic ELF binaries) while nix-built Firefox + geckodriver work;
  CI uses the runner's preinstalled Firefox + a pinned geckodriver download.
  The suite brings up everything itself (migrations, genesis invite, SMTP
  sink, API, built SPA with an /api proxy) and never truncates the database
  — a fresh invite code and a timestamped member per run.
- **i18n:** CI fails on missing nl/fr/en keys.
- **Accessibility:** axe-core in the browser suite over fifteen key pages
  (landing ×3 locales, join, invite, check-email, magic-link-error,
  account, bower ×2 locales, introductions, conversations, funding, safety,
  guidelines) — **zero
  serious/critical violations** is the gate (WCAG 2.2 AA is an acceptance
  criterion; the one critical finding found so far — an unlabeled photo
  upload — was fixed at P0-8). The web package runs axe-core in its
  component tests too
  (happy-dom), so markup regressions surface without a browser. The honest
  WCAG 2.2 AA checklist — what is automated vs the manual pass — lives in
  `docs/accessibility.md` (no conformance claim is made).

---

## 8. Build milestones

| Milestone | Contents |
|---|---|
| **M0 — Foundations** | Monorepo scaffold; CI; Dockerfiles; compose + Caddy; ghcr push + first deploy of a hello-world. |
| **M1 — Identity** | Schema baseline; auth (magic link + passkey, sessions); invite flow (codes, vouchers, budgets, interest form); admin seed. |
| **M2 — Bower** ✅ | Section-wise profile editor; identity/pronouns/attraction (no orientation labels); photos with EXIF stripping; dealbreakers + questionnaire (18 values, pace card); nl/fr/en i18n live. (§0 M2.) |
| **M3 — Matching** ✅ | Eligibility filters; alignment bands; fair-exposure scheduler; daily sets (3–5); one outgoing interest per day; match/silence; "why you're seeing them". (§0 M3.) |
| **M4 — Conversation** ✅ | Shared-prompt openers; graceful close; dormant archiving; notifications (opt-in). (§0 M4.) |
| **M5 — Trust** ✅ | Report/block; moderation queue + audit log; DSA records; export/delete flows; retention jobs. (§0 M5.) |
| **M6 — Launch readiness** ✅ | PWA polish (install, web push); Funding & Promises / safety / guidelines pages; backups + restore drill; DPIA inputs + Art. 30 record + launch checklist; final hardening (CSP, audit triage, WCAG checklist). (§0 M6.) |

---

## 9. Open build decisions

1. ~~**UI kit / styling details**~~ — decided at M1: hand-rolled Tailwind
   components, no headless library (approved by the human; see §0 M1 note 3).
2. ~~**Object storage vs local volume**~~ — decided at M2 planning
   (2026-12-26): **local Docker volume for M2**; the S3/Hetzner driver is
   implemented and unit-tested, switched on via env when a bucket exists.
3. ~~**Identity verification / age assurance vendor**~~ — decided by the
   product owner (2026-12-26): **no third-party age assurance for now.**
   Current age-verification systems (ID-document checks, face-based age
   estimation) are considered too susceptible to misuse and security
   concerns. 18+ enforcement rests on the self-declared attestation shipped
   in M1 (`ageConfirmed` at every entry point) plus M5 trust & safety
   (report/block, moderation). This resolves the spec's §11 open item 3 and
   HANDOFF open question 6; spec §6.1's "18+ with age assurance … publish
   it" wording still needs an amendment or an explicit re-reading (pending
   product-owner approval — the spec is not edited without it). Revisit if
   regulation forces verified assurance before a public launch, or if the
   product owner revisits the position.
4. ~~**Email provider**~~ — deferred to pre-beta (2026-12-26): no M2 code
   depends on it (`MAIL_MODE=smtp` works with any provider); decide when the
   deployed stack needs real outbound email.
5. **Donation rails** — Stripe assumed; decide whether donations open at beta launch or later.
6. **Sentry vs self-hosted GlitchTip** — Sentry EU is less ops; GlitchTip is fully self-hosted.
7. ~~**Web API client: OpenAPI codegen vs shared contracts**~~ — recorded
   (2026-12-27, audit follow-up; the plan predates the code): the web client
   is a hand-written typed `fetch` layer over `packages/contracts` Zod
   schemas — the same schemas the API validates with — not a client generated
   from the OpenAPI document. One source of truth for wire types, no codegen
   step; the OpenAPI document remains served for operators and external
   inspection. See §3 (Frontend, API client).
