# Bowerbird — Prioritised Build TODO (M2 hardening + M3–M6)

**Goal:** work through this file top-to-bottom. It covers the audit
follow-ups for the existing M0–M2 code, then the remaining milestones from
`docs/architecture.md` §8. Complete items in priority order, commit in
small coherent commits, and keep `README.md` / `docs/architecture.md` in
sync.

**Read first (in this order):**

1. `bowerbird-spec.md` (source of truth for _what_; spec wins on conflict)
2. `HANDOFF.md` (binding product constraints, working agreements)
3. `docs/architecture.md` (source of truth for _how_; §0 decisions + §8 roadmap)
4. `AUDIT.md` (findings and evidence for existing defects)

**Non-negotiable rules for every task**

- Never violate spec §2 / HANDOFF §3: bilateral opt-in only, no public
  metrics/rankings/completeness scores, no streaks/FOMO/countdowns/"X liked
  you", declared-only matching, no dark patterns, designed-to-end, no ads/
  data sales/purchases, no infinite feed.
- Do **not** add analytics/tracking, third-party personal-data processors,
  or new external services without human approval (none is available during
  this run; see “Resolved decisions” below).
- Every user-facing string must exist in **nl / fr / en** in
  `apps/web/app/i18n/locales/{nl,fr,en}/common.json`; run
  `pnpm i18n:check`. Server emails are localized too.
- Privacy: EU-only processing, no precise geolocation, no PII in logs,
  EXIF/GPS stripped, secrets hashed at rest, no behavioural/inferred
  profiling, export/delete hooks from the first schema.
- Schema changes go through `drizzle-kit generate` and commit the generated
  migration; never hand-edit migration history. Keep API/web contracts in
  `packages/contracts` as Zod schemas (no `class-validator`).
- Domain logic must have tests. Fairness/scheduler code needs deterministic
  seeded property-style tests. Prefer real-Postgres integration tests for
  new flows.
- Run before finishing each task: `pnpm lint`, `pnpm typecheck`, `pnpm test`,
  `pnpm i18n:check`, `pnpm build`; integration/e2e where relevant:
  `pnpm --filter @bowerbird/api test:e2e` and
  `pnpm --filter @bowerbird/api test:integration` (requires Postgres from
  `deploy/compose.dev.yml`; integration truncates the target DB — test DB
  only).
- Do not invent credentials, push to a remote, or commit `.env`/build output.
- Mark blockers/limitations honestly in docs; do not claim untested features
  work.

---

## Priority map

- **P0 — Existing M0–M2 defects/hardening** (do these before M3)
- **P1 — M3 Matching**
- **P2 — M4 Conversation**
- **P3 — M5 Trust**
- **P4 — M6 Launch readiness**
- **P5 — Human/operator & legal tasks** (do not fake these; prepare docs/placeholders)

---

## Resolved questions & decisions (do not re-ask; implement these)

These resolve the open questions in `HANDOFF.md` §9, `docs/architecture.md`
§9, spec §11, and ambiguities discovered in the audit. Anything marked
**[HUMAN]** cannot be completed autonomously and is tracked in P5.

### Stack / platform (already decided, keep)

- TypeScript strict, pnpm monorepo, NestJS 12 ESM, React Router v8 framework
  mode in SPA mode, Tailwind v4 + hand-rolled accessible primitives, Zod
  contracts, Drizzle/PostgreSQL 17, React Query, react-i18next, Jest/Vitest.
- Add `pg-boss` for durable jobs (M3 daily sets, M4 archive, M5/M6 jobs);
  `@nestjs/schedule` remains for housekeeping/retention crons. Do not add
  Redis.
- Images: local Docker volume default (`STORAGE_DRIVER=local`), S3 driver
  ready via env (`STORAGE_DRIVER=s3`). Do not force a storage migration.

### Product / open questions

- **Email provider:** keep generic SMTP (`MAIL_MODE=smtp|memory`); do not
  integrate a provider SDK. Operator picks Brevo/Mailjet at deploy; document
  required SMTP secrets in README. **[HUMAN for credentials]**
- **Donation rails:** do **not** add Stripe/payment processing in this run.
  M6 ships the Funding & Promises/transparency pages (funding sources,
  monthly costs, §8.1 dues process and guarantees, donation policy) with no
  payment gating. Stripe integration + legal/consumer-law review is
  **[HUMAN]** post-goal. No feature may depend on payment.
- **Error tracking:** no third-party tracker (Sentry/GlitchTip) in this run.
  Implement structured pino logs with redaction + request IDs. Any external
  tracker later requires human approval. **[HUMAN decision later]**
- **Age/identity verification:** no third-party age assurance or ID vendor.
  18+ is self-declared attestation at every entry point. For “light identity
  verification” (spec §3), use mailbox ownership proved by magic link +
  invite vouching; do not add a public “verified” badge or score. Document
  this in the trust/safety copy and DPIA inputs. **[No new code vendor]**
- **Language matching (M3):** add optional spoken-language declarations to
  the bower (`languages`: subset of `nl|fr|en`, multi-select, optional).
  Eligibility requires at least one mutually shared language; if a member
  leaves languages undeclared, fall back to their account locale
  (`users.locale`) as a single declared language. Never infer from
  behaviour.
- **Location/distance band (M3):** national Belgium beta; no precise
  geolocation or geocoding. Keep free-text coarse city; normalize
  (trim/case-fold) for a same-city vs elsewhere-in-Belgium explanation band.
  Do not use city as a hard exclusion in M3 (it is explanation/filter
  metadata); never expose precise location.
- **Undeclared declarations rule (M3):** only **positive declared
  conflicts** exclude; an undeclared/empty preference is unconstrained.
  Exception: a member with a declared age range only rejects candidates with
  a known birth year outside it (unknown birth year passes).
- **Gender/attraction compatibility (M3):** map `woman→women`,
  `man→men`, `nonbinary→nonbinary_people`; reject only if both sides are
  declared and either person's gender category is not in the other's
  non-empty attraction set. `undisclosed` gender or empty attraction is
  unconstrained (no rejection).
- **Intent compatibility (M3):** `relationship` only with `relationship`;
  `friends` only with `friends`; `open_ended` compatible with any declared
  intent; undeclared unconstrained.
- **Relationship style (M3 and dealbreakers):** base compatibility:
  `monogamous` conflicts with `open`/`polyamorous`; `open` and
  `polyamorous` are compatible; `exploring` is compatible with all;
  undeclared unconstrained. A declared dealbreaker
  `relationshipStyle.requirement`: `must_be_same` requires equal declared
  looking-for styles (undeclared other style passes by the undeclared rule);
  `compatible_enough` applies the base matrix; `no_preference` no extra
  constraint. Encode the matrix in one documented pure module + tests.
- **Other dealbreakers (M3, mutual):**
  - `children.position`: `want` vs `dont_want` is the only conflict;
    `unsure` and undeclared do not conflict.
  - `smoking`: `partner: non_smoker_only` rejects a declared habit of
    `occasional`/`regular`; `willingToQuit` is not a hard filter (occasional
    only, per existing contract).
  - `faith`: `shares_my_faith` rejects a declared, different practice
    (ignore `undisclosed` as unknown); `open_to_different_faith` and
    `no_preference` do not reject.
  - `politics`: `shares_my_views` rejects a declared, different engagement;
    other values do not reject.
- **Daily set size / day boundary (M3):** 3–5 people per day; target is 5
  when enough eligible candidates exist (config `DAILY_SET_SIZE`, default 5,
  clamp 3..5; if fewer than 3 eligible, show all available — never pad or
  fake). Calendar day/timezone is `Europe/Brussels`. Generation is
  idempotent per member/day.
- **Interest round / closure (M3):** at most one outgoing interest per
  member per `Europe/Brussels` calendar day, enforced by DB uniqueness.
  Interest has no “pass” option. A pending interest expires after 7 days
  (configurable). If a reciprocal yes arrives while pending, create a
  match; otherwise the sender sees neutral “no match this round” closure
  after expiry. Recipients are never told about a pending interest, and
  receiving an interest must never boost exposure/fairness ordering. A
  match is silent to both until formed; never reveal who declined.
- **Matching alignment (M3):** declared-only, no compatibility percentage
  or score exposed. Derive an internal deterministic band from shared
  values count + shared intent + compatible pace declarations (document
  exact formula in the matching module); use bands only to bucket/randomize
  (never rank/order by popularity/engagement). Explanations list concrete
  shared declarations: shared intent, shared value(s), shared language,
  same-city/elsewhere band.
- **Fair exposure (M3):** every eligible member is scheduled into daily
  sets roughly evenly, under-shown first, new members (no prior exposure)
  prioritised; seeded deterministic randomization within alignment bands;
  exposures/interest outcomes never boost a member. Never show a candidate
  again while unseen eligible candidates exist; exclude self, blocked,
  already matched, and recently shown/yes candidates per documented window.
- **Notifications (M4/M6):** opt-in only, default **off** for all event
  types; user-controlled per event (new match, new message; push added at
  M6). No “someone liked you”, no re-engagement, no streak/FOMO copy;
  neutral localized copy; unsubscribe/settings everywhere.
- **Conversation retention (M4→M5):** archive active conversations after
  30 days of inactivity (no notification nag); archived conversations are
  retrievable and restorable; purge archived content after 180 days as part
  of the published retention schedule (M5). Graceful close is one-tap and
  neutral (no blame/read receipts/online status).
- **Moderation/admin access (M5):** admin role from seed script; minimal
  admin API + simple admin web view gated by role. All moderation actions
  write to `audit_log`; statements of reason for content decisions;
  internal complaint/appeal flow; annual transparency metrics page.
- **Account deletion/export (M5):** export returns all personal data as
  downloadable JSON (include profile, account metadata, own invites, photo
  metadata + photo bytes encoded, passkey metadata without secrets, own
  conversations/messages, own reports). Delete revokes sessions/passkeys,
  removes photo storage + rows, clears profile, anonymizes email/account
  (soft-deleted marker) and applies retention rules; document what safety/
  legal records are retained anonymized. Test storage cleanup.
- **GDPR/DSA legal items** (statutes/governance, DPO Art. 37 opinion, DPIA
  legal review, DSA DSC/VRM confirmation, consumer-law review before dues):
  prepare structured docs/checklists with placeholders; do not fabricate
  legal sign-off. **[HUMAN]**
- **Backups (M6):** provide scripts (`pg_dump` + database/photo volume
  backup using restic-compatible commands) and a documented restore drill;
  actual bucket/credentials and off-site credentials are **[HUMAN]**.
- **PWA/service worker privacy (M6):** cache app shell/static assets only;
  never cache `/api/*`, authenticated HTML/data, or photo bytes in
  Workbox; network-only for API; message/photo content must not persist in
  caches.

---

## P0 — Existing defects & hardening (do first)

### [x] P0-1 — Fix invite budget to cap the banked balance, not lifetime invites (Audit F1)

- Files: `apps/api/src/invites/balance.ts`, `balance.spec.ts`,
  `invites.service.ts`, `identity.integration-spec.ts`.
- Model: monthly accrual adds `perMonth` at each whole-month anniversary,
  capped at `cap`; each issued invite (use `invites.createdAt` timestamps)
  draws the bank down at its issuance time. A member issuing regularly
  keeps receiving 2/month; unused bank caps at 5; paused = 0 available
  (existing issued codes remain valid). Update pure function input to use
  issuance timestamps (or equivalent exact simulation) and query them in
  `InvitesService`.
- Acceptance: tests prove (a) issuing 2 every month for 12 months always
  yields 2 available each month; (b) never issuing caps at 5; (c) existing
  integration assertions updated; (d) no behavioural inputs.

### [x] P0-2 — Make the error envelope truly global (Audit F2)

- Files: `apps/api/src/common/error-envelope.filter.ts`, tests, `configure-app.ts`.
- Catch non-`HttpException` errors too; every non-2xx returns
  `{ code, message }` with no internals (`internal_error` for 5xx),
  preserving throw-site envelopes and `fields`. Add tests for a plain
  `throw new Error`, storage/DB-style failure, and 5xx.
- Acceptance: contract `errorResponseSchema` safe-parses all API errors;
  no `statusCode` field leaks.

### [x] P0-3 — Localise validation errors and the error page (Audit F3)

- Files: `packages/contracts` schemas/errors, `api/src/common/zod.pipe.ts`,
  web components using `fieldError`, `SectionCard.tsx`, `root.tsx`, catalogues.
- Stop rendering raw server English validation strings in nl/fr UI. Return
  stable machine-readable field error codes/params from the API (keep
  `message` fallback for logs) and translate them in all three catalogues;
  unknown errors fall back to a localized generic message. Wire field
  errors + validation feedback for **DealbreakersSection** and
  **QuestionnaireSection** too. Localize `root.tsx` ErrorBoundary, add a
  localized document title/meta description per locale.
- Acceptance: tests on `/nl` and `/fr` show no raw English/server schema
  text; every form with a validation failure shows accessible feedback.

### [x] P0-4 — Photo upload/delete hardening (Audit F4)

- Lock the owner row or use a transactional/constraint-safe cap check so
  concurrent uploads cannot exceed 6; test concurrency.
- Fix delete consistency (artifact + row; no orphan/500 half-state) and
  return envelope errors. Set private/no-store cache headers on
  authenticated photo responses. Consistent `payload_too_large` code for
  both multer and pipeline too-large. Reset file input after failed upload
  and show localized errors for network/unknown failures too.
- Acceptance: tests for cap race behavior, delete failure path, headers,
  error code.

### [x] P0-5 — Scope/clear frontend query cache per user (Audit F5)

- Clear user-scoped queries (`profile`, `photos`, `passkeys`,
  `invite-balance`, and future M3+ keys) on logout/login identity change;
  extract a shared `RequireSession` guard that distinguishes transport
  errors from signed-out and doesn't redirect on network failures.
- Acceptance: test switching sessions in one tab never shows previous
  member's profile/photos; session error state is handled gracefully.

### [x] P0-6 — Profile validation/consistency cleanup (Audit F6/F7/low items)

- Validate merged age range against stored row on partial PUT; add test.
- Export shared limits/constants from contracts (`MAX_PHOTOS`,
  questionnaire max, upload size display) and consume in API/web;
  make structured field clearing consistent (`null` normalizes to `{}`/`[]`
  or document/implement uniformly).
- Make partner dealbreaker selects conditional on their parent topic or
  accept/store partner-only declarations; test no silent drop.
- Fix non-integer numeric inputs (birth year/age) to surface validation
  rather than silently clearing; keep `birthYear` max dynamic (not computed
  once at import); make magic-link email TTL interpolate configured value.
- Add missing S3 driver unit tests; update architecture/README claims;
  clean stale TODOs (Home, i18n, pino) and record the OpenAPI/Zod decision.
- Acceptance: tests added for each; docs match reality.

### [x] P0-7 — Structured redacted logging (Audit F8)

- Add `nestjs-pino`/pino with request IDs and redaction; remove recipient
  emails and all PII/tokens from log messages (MailService, services).
  Respect `NODE_ENV`/test silence; keep logs useful; no external transport.
- Acceptance: tests capture logs and assert no email/token; app starts in
  all modes; docs updated.

### [x] P0-8 — Committed browser E2E + accessibility gate (Audit F9)

- Add Playwright (or equivalent committed harness) covering: landing,
  invite redeem → magic link (Mirror/Mailpit memory or test SMTP) → account,
  bower six sections save/reload, photo upload + EXIF-stripped bytes check,
  photo cap, nl/fr/en surfaces; add automated axe checks on key pages.
  Wire into CI (can reuse Postgres service; do not require external
  network/credentials; build/serve SPA + API locally). Also add a simple
  guard in test DB helper refusing obviously non-test DB names.
- Acceptance: `pnpm test:e2e` (or documented workspace command) passes
  locally/CI; CI includes it; zero serious/critical axe violations (or
  documented justified exceptions).

_Done 2026-12-27 (local commit). Equivalent harness: `apps/e2e` — committed
node:test suite driving real headless Firefox over W3C/WebDriver
(geckodriver), not Playwright: its downloaded browsers cannot run on the
project's NixOS dev machines (stub loader refuses generic ELFs). 24 checks:
full invite → magic link → bower journey (save/reload/API verification,
EXIF-strip proof on served bytes, caps, fr/en) + axe over 10 pages with
zero serious/critical violations (the one critical finding — unlabeled
photo upload — was fixed, no exceptions needed). `src/run.mjs` brings up
the whole stack itself (migrations, genesis seed, SMTP sink, API, SPA +
/api proxy) — no external network/credentials; CI `browser-e2e` job uses a
Postgres service + pinned geckodriver download + the runner's Firefox.
Test-DB guard: `apps/api/src/config/test-db-guard.ts` (unit-tested, wired
into `prepareDatabase`, reused by the e2e stack). Docs: architecture §0
M2.9/§2/§7, README "Browser e2e + accessibility suite"._

### [x] P0-9 — Small security/UX hygiene batch

- Send actual `ageConfirmed` checkbox state in Invite/Intake payloads;
  add explicit age attestation to admin seed (`--age-confirmed` or
  documented equivalent) or correct the doc claim; ensure token/cookie
  code has no regressions.
- Add `Cache-Control: private, no-store` where appropriate; document magic
  link GET scanner trade-off and (if feasible without breaking email flow)
  harden link landing; handle soft-deleted email re-registration without
  500 (or track clearly for M5 deletion work).
- Acceptance: tests for payload attestation and soft-delete edge; docs
  updated.

_Done 2026-12-27 (local commit)._

- **Payload attestation**: `ageConfirmed` is now a shared `ageAttestation`
  contract schema (boolean wire type, only `true` validates, stable
  `ageAttestation` rule param); Invite + Intake forms send the actual
  checkbox state — a bypassed submit fails validation with a localized
  message (`errors.rules.ageAttestation`, nl/fr/en) instead of claiming an
  attestation never given. Contract tests cover the rule param.
- **Seed attestation**: `--email` now requires `--age-confirmed` (explicit
  operator attestation, recorded in the audit_log entry; parseArgs unit
  tests); architecture §0 M1.16 corrected to match reality.
- **Cache hygiene**: one global `private, no-store` middleware in
  `configureApp` (e2e-asserted on success + error responses); the photo
  routes' per-route header became redundant and was removed.
- **Magic-link scanner hardening**: the emailed GET now serves a localized
  no-JS confirmation page (`magic-link-landing.ts`, inline nl/fr/en like
  the email templates) and consumes nothing; the POST (the form) consumes
  the token → session → redirect. Integration tests prove the GET consumes
  nothing; the browser e2e suite clicks through the page. Trade-off
  (one extra click) documented in architecture §4 + §0 M1.5.
- **Soft-deleted email re-registration**: `consume`/`validate` detect the
  erased row and fail cleanly (`MagicLinkEmailUnavailableError`) onto the
  same quiet error page — never a unique-constraint 500 — logging the
  pseudonymous id only; integration test covers it; revive-vs-new stays
  tracked for M5.
- Token/cookie regressions: full identity suite (50 integration + 3 e2e +
  92 unit), browser e2e 24/24 and web 56/56 green at this commit.

---

## P1 — M3: Matching

### [x] P1-1 — Matching contracts + schema/migrations

- Extend `packages/contracts` with:
  - optional spoken `languages` (`nl|fr|en` unique non-empty subset) on
    profile update/response; bower UI + i18n + tests.
  - introduction/profile public view schemas, daily set response
    (`date`, `introductions[]` with candidate view + `why[]` explanation
    keys/params, `outgoingInterestUsed`, closure state), interest request/
    response (no rejection info), match/closure schemas.
  - Limits/constants exported from contracts where shared.
- New Drizzle tables + migration:
  - `daily_introductions` (viewerUserId, candidateUserId, day,
    alignmentBand, why jsonb, createdAt; unique(viewer,candidate,day),
    indexes for viewer/day and candidate exposure counts)
  - `interests` (fromUserId, toUserId, day, createdAt, expiresAt;
    unique(fromUserId, day), prevent duplicate pending/yes pairs as
    appropriate, checks/indices; only yes)
  - `matches` (ordered pair userLowId/userHighId, createdAt, status;
    unique pair; indices)
  - any exposure/fairness ledger needed for deterministic under-shown
    counting; no public metric columns.
- Acceptance: migrations apply cleanly from empty DB; contracts tests;
  existing integration suites pass.

_Done 2026-12-27 (local commit)._

- **Contracts** (`packages/contracts/src/matching.ts`): `introduction
CandidateSchema` — the privacy floor (userId/gender/pronouns/birthYear/
  city/bio/languages/photoIds only; zod strips anything a buggy service
  might attach); `WHY_BULLET_KEYS` (sharedIntent/sharedValues/
  sharedLanguage/sameCity/elsewhereInBelgium) + `whyBulletSchema`
  (primitive params only — never a score); `dailySetSchema` (date,
  introductions with min-1 why bullet, outgoingInterestUsed,
  pendingInterest expiry, closure); `roundOutcomeSchema` (matched|closed
  discriminated union — no "declined" outcome exists); interest
  request/accepted (yes only, acceptance strips extras); match +
  matchList; history entries. Constants `DAILY_SET_SIZE_MIN/MAX/DEFAULT`
  (3/5/5), `INTEREST_TTL_DAYS` (7), `RECENTLY_SHOWN_WINDOW_DAYS` (14).
  Language schemas live in profile.ts (one-way dependency: matching →
  profile; avoids an ESM cycle) — `languages` added to profile update
  (optional nullable) + stored shape (always an array, `[]` = undeclared).
- **Schema/migration** (`0002_brief_groot.sql`): `profiles.languages`
  jsonb NOT NULL default `[]`; `daily_introductions` (unique
  viewer+candidate+day → idempotent generation; viewer+day and candidate
  indexes — the table IS the exposure ledger, no separate fairness
  ledger, no metric columns); `interests` (unique from+day → one outgoing
  interest/day DB-enforced; to-user + expiresAt indexes; **no status
  column** — row existence is the yes, pending = row && future expiry;
  nullable `match_id` outcome link so round history stays exact when the
  same pair interacts in later rounds); `matches` (ordered pair + DB
  check constraint, unique pair, status default active). Verified:
  migrations apply cleanly from an **empty** database, all constraints
  fire (reversed pair, duplicate same-day interest, duplicate daily
  intro), smoke inserts round-trip.
- **Service**: `profiles.service` normalises `languages: null → []` (like
  attraction) and the wire shape always carries the array.
- **Web**: IdentitySection gets a languages ChipGroup (labels from the
  `locale.*` catalogue — each language in its own language); empty
  selection saves `null` (undeclared → locale fallback); nl/fr/en copy
  (`bower.identity.languages(+Hint)`, i18n parity 251×3); component test
  covers toggle + clear-to-null; test stubs mirror the server's
  null→[] normalisation.
- Gates at this commit: contracts 72 (was 49, +23); API tsc + lint + 92
  unit + 52 integration (+2 languages round-trip) + 3 e2e; web 57 (+1) +
  lint + build; `pnpm test:e2e` 24/24.

### [x] P1-2 — Pure deterministic matching domain module

- Location: `apps/api/src/matching/domain/` (no Nest/DB imports).
- Implement:
  - mutual eligibility filter per resolved decisions (gender/attraction,
    intent, relationship style, mutual age range from birth year, shared
    language, mutual dealbreakers, exclude self/deleted/already matched/
    blocked safety hook, no behavioural data).
  - alignment bands from shared values/intent/pace declarations +
    explanation generator (no compatibility %/score output).
  - deterministic seeded RNG (seed from day + member id, stable hash) and
    fair-exposure scheduler: under-shown first, new prioritised, banded
    randomisation, weekly/daily scheduling fairness, no engagement/
    popularity inputs. Export a safety-gate interface (no-op in M3; M5
    wires blocks).
- Tests: table-driven eligibility matrix; undeclared rule; determinism;
  fairness properties (all eligible shown within window when pool permits,
  under-shown prioritised, new member prioritised, no positive feedback,
  no repeats while unseen eligible exist); no two interests/day; band
  randomisation not deterministic top-band-only; explanations truthful.
- Acceptance: all pure tests pass with no DB.

_Done 2026-12-27 (local commit)._

- **`eligibility.ts`**: the full mutual filter in deterministic first-fail
  order — self → blocked/matched/interest-expressed (context sets + the
  exported `SafetyGate` interface, no-op in M3) → attraction/gender
  (woman→women/man→men/nonbinary→nonbinary_people; reject only when both
  sides declared) → intent (open_ended↔any) → relationship style (base
  matrix + `must_be_same`/`compatible_enough`/`no_preference` requirements,
  both directions) → dealbreakers (children want/dont_want; smoking
  non_smoker_only vs declared occasional/regular, willingToQuit never a
  hard filter; faith/politics shares_my_faith/shares_my_views vs declared
  differences, `undisclosed` = unknown) → age ranges (declared range
  rejects only KNOWN birth years outside it — the undeclared-rule
  exception) → language (≥1 shared; undeclared falls back to `users.locale`).
  Every check is mutual; every rule is the product decision, verbatim.
- **`alignment.ts`**: the documented formula — `score = sharedValues +
sharedIntent(strict: equal declarations only) + sharedPaceCount
(equal or "depends"/"either" universals)`; bands high ≥4 / medium ≥2 /
  low. `explainAlignment` emits only truthful bullets (shared intent /
  values / first shared language / same-city vs elsewhere-in-Belgium, the
  latter only when both cities declared); never a score — the daily-set
  min-1 bullet holds by construction (eligibility requires a shared
  language). `normalizeCity` = trim/case-fold/collapse (metadata only).
- **`fairness.ts`**: FNV-1a `stableHash` + mulberry32 + seeded Fisher–
  Yates; `dailySeed(day, viewerId)`. `scheduleDailySet` layers unseen →
  rested (≥14-day window) → recent (only to fill), under-shown first
  (all-time count asc), band bucketing, seeded shuffle inside
  (exposure, band) groups — deterministic per (day, viewer), randomised
  within bands, never padded. `ScheduleCandidate` carries only
  candidateId/count/lastShownDay/band: no engagement input exists to
  leak (spec §5).
- **`interests.ts`**: pure round semantics — 7-day expiry,
  pending/matched/closed derivation, one-per-day check, silent reciprocal
  match. (DB uniqueness remains the hard guarantee; P1-3 enforces in
  transaction.)
- Tests: 78 table-driven/property tests, no DB — eligibility matrix
  (incl. the undeclared rule and both-direction mutuality), band formula
  thresholds + determinism, truthfulness of every bullet, scheduler
  determinism/fairness properties (new-first, under-shown-first, no
  repeats while unseen exist, window boundary at exactly 14 days, band
  randomisation not input-order/top-band-only), interest rules.
- Gates at this commit: API tsc + lint + 170 unit (92 + 78); contracts
  gained a `PaceCard` type export (types only).

### [x] P1-3 — Daily set generation job + API

- Add pg-boss with Postgres queue/worker setup (`apps/api/src/jobs/` or
  matching module); schedule daily generation at 04:00 `Europe/Brussels`
  (idempotent; safe re-run); CLI/script for operators/tests to generate
  for a date. Config `DAILY_SET_SIZE` default 5 clamp 3–5; if pool < 3
  show available. Only active, non-deleted users; create profiles lazily
  only if needed; do not create fake candidates.
- Endpoints (session-guarded, self-scoped):
  - `GET /api/me/introductions/today` — daily set + explanations +
    interest-used + closure/expiry info; generates on-demand if job not
    run? (decide: safe idempotent fallback so users aren't stranded).
  - `GET /api/me/introductions/history` (or equivalent) for neutral
    closures/matches, never exposing who declined.
  - `POST /api/me/interests` `{ toUserId }` — validate candidate is in
    today's set, one/day DB-unique, not self/blocked/matched; transaction
    creates match on reciprocal pending yes, else returns generic
    accepted; no rejection/identity leakage.
  - `GET /api/me/matches` and match view; photo access for candidates in
    current introductions/matches only (owner-only lifted safely).
- Integrations: full flow A sees B, A yes, B sees A later, B yes →
  match; single day constraint; expiry closure; no leakage of pending
  interest via response timing/data; session guards; ownership.
- Acceptance: integration tests green; job idempotent; no endpoint exposes
  email or private data; contracts validated client-side.

_Done 2026-12-27 (local commit)._

- **pg-boss** (`src/jobs/`): `PgBossService` owns the lifecycle (lazy
  start, one instance per process, stopped on shutdown; `JOBS_ENABLED`
  env gate — integration/e2e suites force `false` so no background
  scheduler can race assertions). `MatchingJobsService` registers the
  `matching.daily-sets` schedule at `0 4 * * *` with `tz:
Europe/Brussels` (product decision) and an idempotent work handler
  (pg-boss 12 rejects colons in queue names — `/^[\w.\-/]+$/` — hence the
  dot; `work()` does not create a queue, so registration is
  `createQueue()` (idempotent) → `work()` → `schedule()`, whose name is a
  foreign key onto `queue.name` — both pinned by
  `matching-jobs.service.spec.ts` after the browser e2e stack caught the
  original ordering/name bugs);
  M4's archive job will reuse `JobsModule`. Operator script
  `src/scripts/generate-daily-sets.ts` (`node
dist/scripts/generate-daily-sets.js [--day YYYY-MM-DD]`) generates for
  any date — re-runs are always safe.
- **`DailySetsService`**: generation loads declarations (active,
  non-deleted; missing profile = fully undeclared — never fake
  candidates), exposure counts (`daily_introductions` IS the ledger),
  matched pairs and pending yeses, then runs the pure domain scheduler.
  Idempotent per member/day: a member with a set is never recomputed
  (what was shown stays shown), unique viewer+candidate+day rejects
  concurrent duplicates. `GET today` generates on demand (the resolved
  "safe idempotent fallback" decision). Reads drop ghost cards (erased
  candidates) and return only the privacy-floor candidate view.
- **`InterestsService`**: `expressInterest` runs one transaction —
  advisory xact lock on the pair (concurrent reciprocal "yes" is exact),
  recipient-exists+active, recipient-in-today's-set, not-matched,
  no-earlier-interest, insert (unique from+day is the hard one/day
  guarantee; 23505 → 409), then the reciprocal-pending-yes check forms
  the match (ordered pair, both rows linked). Every envelope is generic:
  no rejection, no recipient state, no enumeration. `history` derives
  matched/closed entries (pending never appear); closure is derived at
  read time — no expiry job mutates rows. `listMatches` returns the
  counterpart behind the same privacy floor.
- **Endpoints** (`MatchingController`, all session-guarded):
  `GET /api/me/introductions/today`, `GET /api/me/introductions/history`,
  `POST /api/me/interests` (201 `{accepted:true}` — identical body
  whether or not the recipient reciprocated), `GET /api/me/matches`.
- **Photos**: owner-only lifted safely — new `GET /api/photos/:id`
  serves bytes to the owner (active account) or a member whose _today's_
  set includes the owner or with whom they have an active match;
  "not allowed" and "no such photo" share one 404 envelope. Management
  routes stay owner-only.
- **Config**: `DAILY_SET_SIZE` (validated 3–5, default 5),
  `INTEREST_TTL_DAYS` (default 7), `JOBS_ENABLED` (default true).
  Contracts gained the `InterestRequest` type export.
- Tests: 18 integration (full bilateral flow → match; one-per-day incl.
  DB-unique 23505 → 409; expiry closure sender-only; no pending
  leakage; matched pairs never re-introduced next day; photo access
  rules incl. erased owner + ghost-card drop; privacy-floor deep scan
  on every endpoint; session guards; generation idempotency) +
  brussels-day DST cases + script parseArgs.
- Gates: API tsc + lint + 183 unit + 70 integration + 3 e2e; contracts 72.

### [x] P1-4 — Introductions UI + i18n + accessibility

- Route `/:lang/introductions` (and account/home CTA); cards for 3–5
  candidates with profile summary, photos via authenticated endpoint, and
  “why you're seeing them” bullets (shared intent/value/language/distance
  band). One “yes” action per day; after use disable with clear neutral
  copy; closure “no match this round”; matched state links toward M4
  conversations; no deck/swipe/infinite feed/counts/streaks. Handle empty
  pool (“nobody new today”) kindly, no FOMO.
- Add nl/fr/en copy + component tests; accessible headings/labels/alerts.
- Acceptance: browser/axe checks (or component tests + Playwright) cover
  daily set, one interest, closure, explanation, match; no raw keys.

_Done 2026-12-27 (local commit)._

- **Route** `/:lang/introductions` (`$lang.introductions.tsx`, RequireSession
  like the bower page): today's-set + matches queries; states loading /
  error (`role="alert"`) / empty pool (kind copy, no FOMO) / cards; neutral
  banners (`role="status"`): closure matched/closed, pending with its expiry
  date, interest-used; one yes per card.
- **Components** (`app/components/introductions/`): `IntroductionCard`
  (positionally-named `aria-label` — never a rank; the matched state
  replaces the yes), `WhyBullets` (stable `key`+`params` → localized,
  reusing the bower catalogues `bower.values.*` /
  `bower.lookingFor.intent*` / `locale.*` — a bullet always says exactly
  what the candidate declared, never a score), `CandidateFacts` (photo via
  the authenticated `/api/photos/:id`; city / birth year / languages /
  pronouns / bio; no gender display — redundant with pronouns).
- **api.ts**: `getTodayIntroductions` / `getIntroductionHistory` /
  `expressInterest` / `listMatches` — parsed client-side with the contracts'
  Zod schemas (the hand-written typed fetch layer, §9.7).
- **CTA**: account page gains the introductions card (bower-card pattern);
  the landing keeps pointing at the account hub.
- **i18n**: new `introductions` section in nl/fr/en (fr formal "vous";
  276 keys × 3, parity check green).
- **Tests**: `test/introductions.test.tsx` (11) — redirect, daily-set
  render (facts/bullets/yes labels/photo src), no raw keys, one-interest-
  per-day spent state, refused-yes alert, pending date, neutral closure,
  matched state (closure + match list + no yes on the matched card), empty
  pool, fr surface — plus axe-core over the rendered page (zero
  serious/critical violations).
- **Browser e2e**: the committed suite gained the introductions journey
  (account CTA → settled daily set, no raw keys, no percentage) and
  `/nl/introductions` in the axe page list — 26/26 green in real Firefox.
- **Found & fixed on the way (P1-3 follow-up, separate commit)**: the
  pg-boss registration crashed API startup when `JOBS_ENABLED=true` —
  queue names reject colons, and the queue row must exist before
  `schedule()` (`work()` does not create one). Now
  `createQueue()` → `work()` → `schedule()`, pinned by
  `matching-jobs.service.spec.ts`; the browser e2e stack caught it because
  the test suites force `JOBS_ENABLED=false`.
- **Matched state → M4 conversations**: conversations don't exist yet, so
  the match surfaces in this page's match list (the M3 approximation);
  `matchId`/`status` in the contracts are the hooks M4 builds on.
- Gates: web tsc/lint/vitest (68)/build + i18n:check; API tsc/lint/187
  unit/70 integration/3 e2e; browser suite 26/26.

### [x] P1-5 — M3 docs/decision sync

- Record M3 decisions in `docs/architecture.md` §0 and update README
  (job setup, new routes, scripts). Document eligibility matrix and
  fairness properties. Keep OpenAPI/Zod decision accurate.
- Acceptance: docs match implementation; no overclaims.

_Done 2026-12-27 (local commit)._

- **architecture.md §0 M3** (10 notes): scope; the pure domain modules;
  the exact alignment formula; the fair-exposure properties; the job runner
  including both pg-boss 12 constraints (queue-name charset;
  `createQueue()` → `work()` → `schedule()` order — found by the browser
  e2e stack); idempotent generation; interest rounds (advisory lock,
  generic envelopes, read-time closure — no expiry job); the safe photo
  lift; contracts/privacy floor; the web page + accessibility. §7 updated
  (26 browser checks; axe over 11 pages + the web component axe) and §8
  marks M3 ✅.
- **README**: new "Daily introductions (M3)" section (the product, how
  sets are generated — 04:00 Europe/Brussels job, on-demand fallback,
  operator script — config and the photo access rule); the browser-e2e
  section updated; roadmap now M0–M3 done.
- **deploy/.env.example**: M3 block (`DAILY_SET_SIZE`, `INTEREST_TTL_DAYS`,
  `JOBS_ENABLED` — documented defaults, all optional).
- **Eligibility matrix + fairness properties**: summarised in architecture
  §0 M3.2–M3.4; the full matrix and every property live in the pure domain
  modules with property-style tests (single source of truth).
- **OpenAPI/Zod decision (§9.7)**: unchanged and accurate — the new web
  client methods follow the hand-written typed fetch layer over the shared
  contracts; the OpenAPI document still serves operators.

---

## P2 — M4: Conversation

### [x] P2-1 — Conversation schema + contracts

- Tables: `conversations` (one per match, unique matchId, status
  active/closed/archived, openedAt, closedAt nullable, archivedAt nullable,
  lastActivityAt, prompt key/id), `messages` (conversationId, senderId,
  body, createdAt; no read receipts/online columns), closure/template
  field (no “who closed” public blame; keep neutral), notifications
  preferences (per user: matches/messages booleans default false).
- Contracts: conversation list/detail, send message, close graceful
  template, archive/restore, notification preferences, shared prompt
  schema. Message validation/length; closed conversations reject sends.
- Acceptance: migration + contract tests; no presence/read-receipt fields.

_Done 2026-12-27 (local commit)._

- **Schema** (`apps/api/src/db/schema.ts`, migration `0003`):
  `conversations` (unique `match_id`, status active/closed/archived,
  openedAt/closedAt/archivedAt/lastActivityAt, `prompt` jsonb + a fixed
  `closeTemplateKey` — no "who closed" field exists, on the wire or in the
  record), `messages` (conversationId/senderId/body/createdAt — no
  read/delivery/reaction columns), `notification_preferences` (per-user
  `new_match`/`new_message` booleans, default false; rows are created
  lazily, absent = off). Applied to the dev DB; the integration truncate
  list covers the new tables.
- **Contracts** (`packages/contracts/src/conversation.ts`): conversation
  list/detail (+ status filter), message schemas, send request (trimmed,
  1–2000 chars — `CONVERSATION_MAX_MESSAGE_LENGTH`), notification
  preferences (stored + partial update), shared prompt schema (stable keys
  `sharedIntent`/`sharedValues`/`sharedLanguage`), retention constants
  (`CONVERSATION_ARCHIVE_AFTER_DAYS` 30, `CONVERSATION_RETENTION_DAYS`
  180). Wire shapes strip unknown keys — presence/read-receipt fields
  cannot ride through even if a buggy service attaches them.
- **Tests**: 19 contract tests (parses, privacy floor, no presence
  fields, validation bounds, prompt keys).

### [x] P2-2 — Conversation service/API + lifecycle jobs

- Open conversation automatically when a match forms (idempotent); seed a
  shared prompt chosen deterministically from shared value/intent with
  localized template keys (scaffold only, no scoring).
- Endpoints: list conversations (active/archived), get messages, post
  message, graceful close (one-tap templated reasons, neutral for both),
  restore archived. No typing/read/online endpoints.
- Jobs: archive inactive active conversations after 30 days (cron/pg-boss;
  no nag notification); purge archived content after retention window
  (M5 can wire final purge; implement timer/status now).
- Notifications: opt-in only (default off); email via localized
  MailService on new match/new message only when enabled; no “liked you”,
  no re-engagement; tests in MAIL_MODE=memory assert no notifications when
  off.
- Acceptance: integration tests (match→conversation→message→close/archive
  /restore, auth/ownership, closed no-send, opt-in notification behavior).

_Done 2026-12-27 (local commit)._

- **Auto-open**: `ConversationsService.openForMatch` runs inside the
  interest transaction (matching `InterestsService`) — unique `match_id` +
  on-conflict-do-nothing: a match never exists without its conversation
  and never gets two. Lazy ensure-on-read covers matches that predate M4.
- **Shared prompt**: `conversations/domain/prompt.ts` — pure and
  deterministic, reusing the matching alignment computation (the same
  inputs as the why bullets): shared intent → shared values → shared
  language (locale fallback counts) → null (never invent a declaration).
  6 unit tests incl. determinism + symmetry.
- **Endpoints** (`/api/me/conversations…`): list (`?status=` filter),
  detail, thread (oldest first), send (closed/archived → one neutral
  409), one-tap close (no body; neutral for both; no "who closed"
  anywhere), restore. Ownership failures share one 404 envelope (no
  enumeration — the photos/interests posture). No typing/read/online
  endpoints exist.
- **Member-directory extraction**: `loadDeclarations`/`loadCandidateViews`
  moved out of the matching services into `MembersModule` — one privacy
  floor for introductions, matches and conversations, no module cycle
  (matching → conversations → members; members is a leaf).
- **Jobs** (pg-boss, same lifecycle as the matching jobs —
  createQueue→work→schedule, dot names): `conversations.archive` (daily
  04:30 Europe/Brussels — 30-day dormancy, no nag) + `conversations.purge`
  (05:00 — 180-day retention, messages cascade; M5 publishes the
  schedule page and reviews the window). Registration order + name
  charset pinned by `conversation-jobs.service.spec.ts` (4 tests).
- **Notifications**: opt-in only, default off; `MailService.sendNotification`
  - nl/fr/en templates — exactly two kinds exist ("newMatch",
    "newMessage"); the template table cannot carry a "liked you" kind.
    Emails never quote a message body or a name and always say how to turn
    notifications off; every failure is logged (redacted) and swallowed — a
    match or a send never fails on email. MAIL_MODE=memory tests assert:
    zero emails when off, one per opted-in member when on, per-event-type
    opt-in (newMessage does not enable match emails).
- **Tests**: 13 integration tests (match→open→prompt→thread→ownership→
  validation→close→closed-no-send→archive→restore→purge+cascade→
  preferences→opt-in emails) over the full app stack. Gates: 197 unit /
  83 integration / 3 API e2e green; lint + tsc clean.

### [x] P2-3 — Conversation UI + i18n/accessibility

- Routes for active/archived conversations, shared prompt header, message
  list/composer, graceful-close templated ending, restore archived,
  notification preference controls in account settings.
- Polling/SSE only (no websockets needed); no read receipts/online/
  typing indicators; no infinite re-engagement; dormant archive gently
  explained; i18n catalogs + component tests.
- Acceptance: tests cover send/close/archive/settings, no banned UI
  affordances, i18n parity/axe.

_Done 2026-12-27 (local commit)._

- **Routes**: `/:lang/conversations` (active; closed endings show inline
  as a state, never a deletion), `/:lang/conversations/archived` (the
  archive, gently explained — cleanup not punishment),
  `/:lang/conversations/:id` (the thread). Account page gains a
  conversations CTA + the NotificationSettings card; matched introduction
  entries link to their conversation (shared `["conversations"]` cache
  entry — one fetch).
- **Thread**: opener banner (ConversationPrompt — the deterministic
  scaffold, localized from `key` + `params`, reusing the bower catalogues
  so an opener always says exactly what both declared), message list
  (mine/theirs, timestamps — nothing derived), composer (trimmed, 2000
  cap), **two-step inline close confirm** (a stray tap can't end a
  thread; the confirm is neutral for both), one-tap restore from the
  archive. Polling only — 10 s while active, off when closed/archived;
  no websockets, and no read/online/typing state exists in the protocol
  for the UI to render.
- **NotificationSettings**: exactly two toggles (new match / new message),
  default off, per-event opt-in; the only controls the product has.
- **i18n**: `conversations` + `notifications` sections in nl/fr/en —
  334 keys × 3, parity gate green; fr stays formal ("vous").
- **Tests**: 18 new component tests (list/archived/thread rendering,
  send via form submit, close-confirm flow, restore flow, settings
  toggles + PUT, fr surface, no raw keys, no banned read/online/typing
  affordances) + axe (zero serious/critical) on list, thread and
  settings. session.test.tsx extended for the new account-page fetch.
- **Gates**: web tsc/lint/build green, 86 vitest tests, browser e2e
  **27/27** (axe gate extended to `/nl/conversations`), i18n parity.

### [x] P2-4 — M4 docs sync

- Update architecture §0 M4 + README routes/preferences; document
  retention windows and notification policy.

_Done 2026-12-27 (local commit)._

- **architecture §0 M4**: new build-notes section (scope, auto-open + lazy
  ensure, the deterministic shared prompt, endpoints + the one 404/409
  envelopes, retention jobs with the exact crons + contracts constants, the
  MembersModule extraction, opt-in notifications, the web routes) — same
  shape as the M3 section.
- **§7**: browser suite 26 → **27 checks**; axe gate eleven → **twelve**
  key pages (conversations added). **§8**: M4 marked ✅.
- **README**: new "Conversations (M4)" section — routes
  (`/nl/conversations`, `/archived`, `/:id`), the no-pressure protocol
  (no read/online/typing/preview fields exist), archive-not-deletion with
  the 30/180-day windows, the opt-in notification policy (two toggles,
  never quote content, always say how to turn off), config pointer;
  roadmap updated; browser-suite section updated (twelve pages).
- **deploy/.env.example**: an M4 note — no env knobs (windows are
  contracts constants; jobs ride `JOBS_ENABLED`; notifications are per
  member), so operators know where the policy lives.

---

## P3 — M5: Trust

### [x] P3-1 — Report/block schema + contracts (2026-12-27)

Done: migration `0004_parched_colleen_wing.sql` (blocks/reports/appeals +
`users.suspended_at`/`banned_at`); contracts `trust.ts` (report/block/
moderation/appeal/complaint/transparency/export shapes, 12 new tests —
101 total); `SafetyService` + `TrustModule` (trust → conversations →
members, no DI cycle); wired blocks into M3 generation (blocked-set gate)

- read-time card drop, interest block gate + suspended/banned recipient
  exclusion, M4 send-path check + `closeForPair` neutral close (same
  graceful template — no "blocked" variant to leak), member-directory
  eligibility excludes suspended/banned (ghost rule applies);
  `trust.integration-spec.ts` (9 tests: baseline eligibility, bilateral
  hiding, no-leak envelopes, no-match-when-blocked, mid-round block refusal,
  match→block→neutral close→409 sends, suspension exclusion, unblock
  restores eligibility, service validation/idempotency/symmetry).
  Decisions: bilateral hiding; blocked-close uses the SAME graceful template;
  closed conversation stays closed after unblock; failure envelopes generic.
  API gates green: 197 unit / 92 integration / 3 API e2e / lint / tsc.

* Tables: `blocks` (blockerId, blockedId, createdAt; unique pair),
  `reports` (reporterId, targetUserId/targetType/targetId, reason enum/
  category, details, status, createdAt, reviewedAt, resolution/action,
  statementOfReason, appeal fields; no public counts), moderation
  actions/records (append to `audit_log`; statements of reason),
  complaints/appeals, user moderation status (`suspended_at`/`banned_at`
  or equivalent), retention/export request tracking if needed.
* Contracts for report/block, moderation queue/actions, statements of
  reason, complaint/appeal, transparency metrics, export/delete.
* Wire blocks/safety status into M3 eligibility/day-set/matching and M4
  messaging (blocked pairs cannot be introduced/message; block hides
  gracefully without exposing blocker to blocked where possible; existing
  conversation closes neutrally/archives).
* Acceptance: contracts/migrations/tests; blocked users excluded from
  eligibility and cannot send.

### [x] P3-2 — Report/block API + member UI everywhere (2026-12-27)

Done — API: `TrustController` (POST/DELETE `/me/blocks` 204 idempotent;
POST `/me/reports` notice-and-action 201 with the own-report view,
5/hour per-member throttle; GET `/me/reports` strictly self-scoped);
`ReportsService` (self-report 400, unknown target one generic 404, pending
queue ingestion); audit entries `block_created`/`block_removed`
(conditional — idempotent ops write nothing) and `report_filed`;
`UserThrottlerGuard` tracks the hashed session so per-member limits are
real (fallback IP for anonymous). API tests:
`trust-endpoints.integration-spec.ts` (6).
UI: `SafetyMenu` (inline-confirmed block + category/details report behind
a quiet disclosure) on introduction cards and the conversation view;
`TrustSection` on the account page lists only the member's own reports
(status + resolution + DSA Art. 17 statement); `api.ts` client methods;
nl/fr/en catalogs (372 keys × 3, `i18n:check` OK); logout F5 test waits
for the reports query to settle (cache-clear race). `docs/safety.md`
documents the leak-proof model (no wire shape can carry a block state;
identical envelopes; internal reports; no public counts).
Web tests: `trust.test.tsx` (8) — 94 total green; lint/typecheck/build
OK. API gates: 197 unit / 98 integration / 3 e2e.

- Endpoints for block/unblock, report (notice-and-action), list own
  reports? (no public metrics; only own status); block/report available on
  introductions/profile, conversations/messages, and photos. Validate
  reasons; rate-limit; audit.
- UI controls localized nl/fr/en on introduction cards, conversation
  view/messages, and account/trust settings; confirmations accessible;
  blocking never reveals reporter identity in ways that violate safety
  (document model). Tests.
- Acceptance: integration + component tests; blocked pair cannot
  match/message; reports enter queue.

### [x] P3-3 — Moderation admin queue + DSA machinery (2026-12-27)

Done — API: `AdminGuard` (session + role=admin; member → 403, anonymous →
401); `ModerationService`/`ModerationController` (queue — the only shape
with both member ids; actions dismiss/warning/suspension/ban/pause|resume
invites with server-enforced statements of reason for member-affecting
ones; suspension/ban set the marker AND revoke sessions; pause/resume are
user-level budget toggles that never resolve a report; one report-closing
action per report → 409); appeal/complaint flow end to end (member files
on own resolved report or as a complaint, admin resolves upheld/rejected
with statement, report appealStatus synced); `GET /me/moderation-notices`
(the affected member's Art. 17 view — resolution + statement, no reporter
identity); public aggregate-only `GET /api/transparency`; session
validation refuses suspended/banned users. Contracts:
moderationReportListQuerySchema, appealResolutionRequestSchema,
moderationNoticeListSchema (102 tests). UI: role-gated `/:lang/admin`
(report + appeal queues, action forms with required statements), public
`/:lang/transparency` (aggregates + single point of contact = in-app
complaint flow), account trust section extended (notices, appeals,
complaints), nl/fr/en (436 keys × 3). `docs/safety.md` extended (§6/§7).
Tests: `moderation.integration-spec.ts` (7), `moderation-ui.test.tsx` (8)
— web 102 total; browser e2e 27/27 (run 7).

- Admin role endpoints (session + role guard): list reports/queue, review,
  dismiss/warn/suspend/ban users, pause an inviter’s budget (spec §3.1
  serious abuse), record statement of reason, handle appeals/complaints
  (internal complaint-handling). Every action writes append-only
  `audit_log` (actor, target, action, payload, timestamp). Ban/suspend
  revokes sessions or blocks session validation; no public moderation
  metrics/badges.
- Minimal admin web view gated by role (reports queue + actions), or
  documented API + tiny UI; must be accessible and localized (admin copy
  may be nl/fr/en too).
- DSA: notice-and-action endpoint/form, statements-of-reason storage and
  user access, single point of contact page/endpoint, transparency report
  data aggregation (moderation volume/response times/outcomes;
  gender-balance metric per spec §5 published via transparency page).
- Acceptance: admin authorization tests (member 403), audit entries,
  appeal flow, no public ranking/leakage; tests.

### [x] P3-4 — Export/delete rights + retention jobs (2026-12-27)

Done — API: `ExportModule` (`GET /api/me/export` — the full
`exportSchema`: account, complete bower incl. questionnaire/dealbreakers,
photo metadata + stored bytes base64, passkey metadata WITHOUT secrets,
own invites, own conversations + threads with counterparts behind the
SAME privacy floor (ghost rule drops erased counterparts), own reports,
notification prefs; 3/hour/member). `DELETE /api/me` — erasure: photo
ARTIFACTS deleted storage-first (storage outage aborts the erasure
retry-safely, nothing commits, `storage_unavailable`), sessions +
passkeys + magic links (they carry the address) + notification prefs +
outgoing interests + viewer introduction history removed, invite vouching
references nulled, profile row deleted, email anonymised to
`erased:<userId>@erased.invalid` which RELEASES the original address
(re-registration works — no unique-key 500), `deleted_at` set, moderation
markers kept, `account_erased` audit entry; safety records (reports/
appeals/audit) retained anonymised (Art. 17(3)(e)). Housekeeping: intake
retention ceiling — 12 months (`INTAKE_RETENTION_DAYS`, nightly
`purge-stale-intake`); conversation archive/purge already ran via pg-boss
(M4) — documented, not duplicated. UI: account `DataSection` — export
download (Blob → JSON file) + two-step inline erase confirmation with
the logout-pattern session drop. `docs/retention.md` written (every
mechanism named); `docs/safety.md` cross-links it. Tests:
`export-delete.integration-spec.ts` (7 — completeness/contract round-trip,
ghost rule, 401, export rate limit, full erasure cleanup incl. artifact
files + released address, storage-outage abort, intake purge); web `data-rights.test.tsx`
(2) — web 104 vitest / 451 keys × 3; browser e2e 27/27 (run 8).

### [x] P3-5 — M5 docs sync + trust copy (2026-12-27)

Done — architecture §0 gains the M5 section (blocking/reports/moderation/
appeals/transparency/audit/data rights/retention — eight notes, every
mechanism named), the §8 milestone table marks M5 ✅, the §4 auth note's
"revive-vs-new" question is recorded as settled (anonymise + new account),
the M4 retention note points at `docs/retention.md`, and the repo-layout
docs listing includes safety.md/retention.md. README: intro updated to M5,
Documentation list links safety.md + retention.md, new "Safety, trust &
your data (M5)" section (blocks/reports/transparency/export-erasure + the
light-verification copy: mailbox + vouching, no badges), roadmap updated.
`docs/safety.md`: §7 audit list completed (`account_erased`), new §8
verification model (mailbox + vouching + self-declared 18+, no trust
scores/badges/counts — structural, spec §2.2). DSA statements/complaints
(§6) and transparency metrics (§6 + §0 M5 note 5) documented; the join/
invite UI copy already carries the vouching story ("Every member arrives
through someone they trust").

---

## P4 — M6: Launch readiness

### [x] P4-1 — Installable PWA (privacy-safe) (2026-12-27)

Done — `vite-plugin-pwa` (Workbox generateSW) wired in
`apps/web/vite.config.ts`: precache = build artefacts only (hashed
JS/CSS/shell/committed icons — generated dependency-free by
`scripts/generate-icons.mjs`, 4x-supersampled origami-bird mark in
emerald-800/stone-50, maskable variant included); **no runtimeCaching at
all** → `/api/*` (incl. photos) is always network-only; navigate fallback
denylists `/api`. Manifest: brand + icons + colours + `start_url: "/"`
(locale-redirect route) + standalone; **no description/lang** — a static
manifest can't be localised and every string must exist in nl/fr/en
(documented decision). Manifest link via the root route's `links` export
(the plugin's HTML injection is overwritten by RR's SPA shell generation —
found by the e2e). Updates: hand-rolled `app/lib/pwa.ts` (no
workbox-window dep) + one quiet dismissible `UpdatePrompt` banner —
nothing reloads without the member pressing the button (SKIP_WAITING →
one reload); registration inert outside production builds. nginx:
`no-cache` for sw.js/manifest, short cache for icons (Caddy proxies to
nginx; no Caddy change needed). Docs: architecture §0 M6.1 + §7 (31
checks), README "Installable app (M6)". Tests: `test/pwa.test.ts` (7 —
inert in dev/test, update-found/already-waiting/dispose/failing-register,
activateUpdate SKIP_WAITING+reload); browser e2e +4 checks (built manifest
fields, sw.js posture incl. no `/api` precache + denylist + SKIP_WAITING,
live Firefox registration + manifest link/content-type, **Cache API holds
zero `/api` entries after real traffic** — the privacy guarantee, tested).
Full `pnpm test:e2e` green: 31/31 browser checks.

- Add `vite-plugin-pwa`/Workbox config: manifest (name, icons generated/
  committed, theme, start_url respecting locale redirect, display
  standalone), service worker precaches app shell/static assets only;
  **network-only for `/api/*` and no caching of authenticated data/photos**;
  update prompts respectful (no nagging); installable mobile-first.
- Add tests/build verification and docs; ensure existing SPA routes work
  offline-shell/no stale data. Update Caddy/nginx cache rules if needed.
- Acceptance: build emits manifest/SW; tests assert API not cached;
  Lighthouse/PWA sanity or documented checks; no privacy leaks.

### [x] P4-2 — Opt-in Web Push (VAPID) (2026-12-27)

Done — Backend: `pushSubscriptions` table (migration `0005`, generated;
endpoint unique, user FK cascade) + contracts (`push.ts` subscription
shapes, export push METADATA = endpoint+createdAt, never the keys — same
posture as passkeys). `PushModule` (`src/push/`): subscribe/unsubscribe/
public-key endpoints, per-member cap (40), dead-endpoint (404/410) cleanup
on failed send. **Fail-safe VAPID**: without all three env values the
service is inert and `/api/push/public-key` reports `null` — the client
then offers no push at all (dev stack ships no keys on purpose; production
keys operator-generated via `npx web-push generate-vapid-keys`, README +
`.env.example`). **Transport seam** (`PUSH_TRANSPORT` token + injectable
`PushTransport`, default wraps `web-push`): integration tests override with
a fake — and `web-push` v4 is pure ESM (named exports only), so the original
default import was a latent production bug, caught by the seam. **Neutral
payloads by construction** (`push-templates.ts`): `{title, body, url}` — a
localised hint, no message content, no names (lock screens are shared
surfaces); visible-only subscriptions; wired into conversations as an
independent channel (mail failure never blocks push, push failure never
blocks mail). Web: `app/lib/push.ts` never-throws helpers; NotificationSettings
push row renders only when browser supports push AND server has a key
(fail-safe); `app/sw.js` (moved to injectManifest, plain JS, iife) renders
the payload verbatim + notificationclick focus/navigate. Found & fixed while
wiring: React Router writes `index.html` only AFTER every plugin's
closeBundle, so the build-dir glob never saw the SPA shell — and
`createHandlerBoundToURL` throws for non-precached URLs, silently dropping
the navigation route (latent in the P4-1 generateSW build too, proven via a
vm shim); fixed via `additionalManifestEntries` pinning `/index.html` with a
per-build revision. Docs: architecture §0 M6.2 + §3/§7, README push section,
`.env.example` VAPID block, retention.md. Tests: contracts push schemas, API
unit (templates + service) + **10 integration** (guards, round-trip
keys-stripped, refresh, cap, validation, opt-in gates + neutral payload +
TTL, 410-delete, failure-keep), web `push.test.ts` + conversations/data-rights
fixtures; browser e2e public-key check (null = unconfigured, dev default).
Gates: contracts 111 / API 214 unit + 122 integration + 3 e2e / web 125 /
browser e2e **32/32** green.

- Backend: subscription table/contracts (endpoint, keys, userId, createdAt,
  opt-in event prefs), VAPID env config (fail-safe if unset; no external
  service), `web-push` sending only user-enabled events (new match/new
  message), unsubscribe/cleanup, no “liked you”/engagement payloads,
  minimal/no message content (avoid sensitive lock-screen data by default;
  decide neutral payload), localization nl/fr/en.
- Web: service worker push/notificationclick handlers, permission request
  only after explicit action + settings, unsubscribe, tests/mocks; iOS
  installation note in copy/docs.
- Acceptance: tests for opt-in/out and payload policy; no push when
  disabled; docs for VAPID key generation/secrets (operator supplies).

### [x] P4-3 — Funding & Promises, transparency, safety pages (nl/fr/en) (2026-12-27)

Done — three public routes under `:lang` (no session), linked from a shared
`PublicFooter` (landing + the new pages; the pre-existing transparency page
keeps its own footer and is linked from all of them):

- **`/funding` — Funding & Promises** (spec §8/§8.1/§8.2): structure
  (vzw/ASBL, member-vote conversion clause), current funding (founding team +
  donations), the §7 anti-patterns as explicit promises, the monthly
  financials commitment, the §8.1 dues process (5 steps) + guarantees
  (3), and the donation policy. **No payment integration** (resolved
  decision — page + policy live, rails + consumer-law review [HUMAN] later).
  The monthly figures are an honest **"to be published" placeholder** (test
  asserts no `€`-number) — no fabricated costs/runway, no legal-compliance
  claims.
- **`/safety` — Safety & Support** (spec §4.6/§6): the structural safety
  model as built, safe-meeting guidance, help channels. The only external
  number cited is **112** (real pan-European emergency line) — no invented
  helplines/URLs; external-resources list is an honest "being built out"
  note.
- **`/guidelines` — Community Guidelines** (spec §6): the principles the
  machinery already enforces, plus a **honest co-creation status**
  (founding-team draft, to be co-created per language community once the
  member-governed structure exists — no fabricated member involvement).
- The transparency page (DSA aggregates) already existed (P3-3) and is
  linked from all three.
- i18n: `footer`/`funding`/`safetyResources`/`guidelines` sections in
  nl/fr/en (fr formal "vous"); parity **541×3** green. Tests:
  `test/public-pages.test.tsx` (9 — nl/fr/en rendering, no raw keys, the
  honest placeholders, footer links, axe zero serious/critical on all three).
- Docs: README "Funding, safety & community (M6)" section; architecture
  §0 M6.3. Browser-level axe for funding/safety is folded into the P4-6
  final accessibility pass (which lists them explicitly).
- Gates: web lint/tsc/vitest **134**/build; root lint/tsc/test (contracts
  111 / API 214 / web 134)/i18n/build green; browser e2e **32/32** (landing
  footer change axe-clean in real Firefox).

- Public pages: Funding & Promises live from day one per spec §8: current
  funding sources, monthly costs, runway/plan, written §8.1 dues process
  with guarantees, donations optional/never gate features (no payment
  integration in this run), transparency page (published gender balance
  metric per spec §5, moderation volumes/response times/outcomes data from
  admin aggregation, DSA contact), safety resources + community guidelines
  pages in all three languages (honest co-creation status; don't fabricate
  member co-creation), links from landing/footer.
- Ensure no hardcoded strings; i18n parity; accessible; no dark patterns.
- Acceptance: routes render nl/fr/en with tests/axe; content matches spec;
  no fake metrics/legal claims.

### [x] P4-4 — DPIA inputs, Article 30 record, legal/ ops docs (2026-12-27)

Done — three docs, grounded in the implemented data model
(`apps/api/src/db/schema.ts` + `docs/retention.md` + `docs/safety.md`),
linked from the README + architecture §0 M6.4/§2:

- **`docs/dpia.md`** — DPIA **inputs** for legal review: processing
  activities, data categories (special category = gender identity, sexual
  orientation, religion/belief, political opinion — verified in
  `profiles`/`dealbreakers`/`intake`), lawful bases (contract / consent /
  Art. 9(2)(a) explicit consent), minimisation (declared-only, birth year,
  coarse city, EXIF-strip, hashed tokens, privacy-floor shapes), retention,
  EU-only hosting, processors (email/storage/hosting/push-service — no
  analytics/trackers/age vendors), risks & mitigations table, security.
  **No DPIA conclusion or compliance sign-off asserted** — the DPO Art. 37
  question + sign-off + transfer re-check are **[HUMAN]**.
- **`docs/records-of-processing.md`** — the GDPR **Art. 30** ROPA: nine
  processing activities (identity, bower, photos, introductions/matches,
  conversations, trust & safety, notifications, intake, export/erasure),
  each with purpose/data/special-category/subjects/lawful basis/recipients/
  retention/transfers, plus special-category summary, recipients,
  sub-processors, security. Controller/contact + review sign-off **[HUMAN]**.
- **`docs/launch-checklist.md`** — operational + legal checklist: statutes/
  governance, DPO/DPIA/Art. 30, breach/72h + DSR runbooks, DSA (single point
  of contact, notice-and-action, statements of reason, transparency, DSC/VRM
  confirmation), consumer-law review before dues, operations/credentials,
  pre-launch sign-off gate. **[HUMAN]** sign-offs marked; **no compliance
  claim made**.
- Acceptance met: docs complete enough for legal review; linked from README.
  No code changed (docs-only), so no test gates apply; README prettier-clean.

- Create `docs/dpia.md` (processing activities, special-category data,
  lawful bases contract/consent, minimisation, retention, EU hosting,
  processors/email/storage, risks and mitigations, DPIA conclusion
  placeholder for legal review), `docs/records-of-processing.md` (Art. 30),
  and `docs/launch-checklist.md` covering DPO question, DSA DSC/VRM
  confirmation, statutes governance, consumer-law review before dues,
  retention schedule, breach/72h workflow, data-subject-rights runbook,
  single point of contact.
- Mark legal sign-offs as **[HUMAN]**; do not assert compliance sign-off.
- Acceptance: docs complete enough for legal review; linked from README.

### [x] P4-5 — Backups + restore drill (2026-12-27)

Done — `deploy/backup/` (backup.sh / restore.sh / restore-drill.sh +
README.md), `apps/api/src/scripts/verify-restore.ts` (+ spec, +
`db:verify-restore` script), `.env.example` backup section, README +
architecture §0 M6.5/§2 + launch-checklist synced:

- **`backup.sh`** — `pg_dump -Fc` of the DB + tarball of the photos volume
  into one timestamped dir with manifest (row counts, sizes) + sha256
  checksums; dump/archive **verified** (`pg_restore --list` / `tar -tzf`)
  before OK; env-var driven (container/user/db/photos-source), no secrets;
  `set -euo pipefail` + preflight checks = fails loudly.
- **`restore.sh`** — `pg_restore --clean --if-exists --no-owner
--exit-on-error` + photos extract; TTY confirmation or `--yes`; prints
  the target before touching anything.
- **`restore-drill.sh`** — the acceptance test, run and **PASSING**: seeds
  the dev DB if empty, backs up, restores into throwaway `bowerbird_drill`
  (+ photos to a temp dir), verifies three ways — (a) row counts match the
  source (9 tables), (b) **the app reads the restored data** through its
  own drizzle client (`verify-restore.js` counts all 19 schema tables),
  (c) photo bytes sha256-identical after round-trip (22 files) — then drops
  the drill DB. Guards: refuses the production container + production-ish
  drill names (same whole-word rule as the test-db guard). The first drill
  run failed loudly exactly when scripts were mis-wired (dev photo rows are
  e2e fixtures whose files live outside the volume) → the drill verifies
  the byte round-trip; the DB↔disk join stays a production check
  (`verify-restore --photos-dir`), documented.
- **README** (`deploy/backup/README.md`) — what/why (two stateful volumes,
  nothing else), cron + systemd timer examples, restic off-site with env
  placeholders, RPO (≤24h daily, hot dump; hourly option) / RTO (minutes;
  honest dev-scale caveat + re-measure [HUMAN]), operator secret setup
  **[HUMAN]**, never-committed rules. `backups/` gitignored.
- Gates: API build + script specs (verify-restore spec: parseArgs + pure
  photo check), drill run end-to-end, root lint/typecheck/test/i18n/build.

- Add `deploy/backup/` scripts (pg_dump + database/photos volume backup,
  documented restic-compatible off-site usage, env placeholders), scheduled
  cron/systemd example and README instructions. Add a local restore drill
  script/doc and run/test a restore against a throwaway local Postgres +
  photo volume; verify app reads restored data; document RPO/RTO and
  operator secret setup **[HUMAN]**.
- Acceptance: restore drill documented and reproducible locally; script
  fails loudly on errors; no credentials committed.

### [x] P4-6 — Final hardening & launch readiness checks (2026-12-27)

Done — security pass, accessibility pass, full CI-equivalent gates, docs
synced (README milestone status + docs list, architecture §0 M6.6/§2/§7/§8):

- **CSP + headers:** CSP carries per-build script hashes of the SPA's
  inline React Router bootstrap scripts → generated at build time
  (`apps/web/scripts/csp.mjs` + unit tests + `.d.mts`; web Dockerfile
  emits `/etc/nginx/csp.conf`, nginx includes it for the HTML shell; the
  e2e static server serves the same policy so the browser suite validates
  it for real). **The suite caught a real bug**: unquoted CSP hashes are
  parsed as host sources → every inline script blocked → whole shell dead
  (32/35 failing); fixed to CSP3-quoted form, 35/35 green. Caddy adds
  `X-Frame-Options: DENY` + `Permissions-Policy` (camera/mic/geolocation/
  payment/topics off — none exist in the product); magic-link landing keeps
  its own strict per-page CSP meta; `TODO(M6)` comment resolved.
- **Reviewed, unchanged by design:** cookies (httpOnly + SameSite=Lax +
  Secure-in-prod), rate limits (120/min global + session-aware
  `UserThrottlerGuard` + per-route 3–30/h), photo/API cache headers (every
  API response `private, no-store` — access-controlled bytes; documented
  why caching photos isn't worth the staleness risk at launch scale).
- **`pnpm audit` triage:** 1 critical (`pnpm` toolchain itself) → bumped
  to 12.10.0 (`packageManager` + both Dockerfiles; `pmOnFail: ignore` in
  pnpm-workspace.yaml keeps restricted runtimes working). 5 moderate =
  build/test-time only (esbuild 0.18 via drizzle-kit's deprecated
  `@esbuild-kit` loader; minimatch/glob via workbox-build + jest tooling)
  — production graph clean (`pnpm audit --prod` → tooling only).
- **No analytics/tracking/external processors:** source scan clean (no
  SDKs, no external resource loads; prod deps all self-hosted-oriented);
  processor list unchanged (`docs/dpia.md` §7).
- **Accessibility:** browser axe extended 12 → **15 pages** (+ funding /
  safety / guidelines; checks 32 → **35**, all green); `docs/
accessibility.md` = honest WCAG 2.2 AA checklist (automated coverage vs
  manual pass; no conformance claim; trust/report UI lives in the
  axe-checked account/introductions/conversations pages).
- **Full CI-equivalent locally:** lint, typecheck, test (contracts 111 /
  API 218 unit + 122 integration + 3 e2e / web 143), i18n 541×3, build,
  browser e2e **35/35** — all green at this commit.
- Acceptance met: all gates green; docs honest (no fabricated claims);
  ready for operator deployment (remaining = [HUMAN] launch checklist).

- Security pass: Caddy CSP + headers review, cookie flags, rate limits,
  photo cache headers, dependency audit (`pnpm audit` triage), ensure no
  analytics/tracking/no external processors, secrets in `.env.example` docs.
- Accessibility pass: axe on key pages (landing, invite/join, bower,
  introductions, conversations, trust/report, funding/safety), fix
  violations; WCAG 2.2 AA checklist.
- Run full CI-equivalent locally including integration + browser E2E; update
  README milestone status, architecture §0 M6, and any changed decisions.
- Acceptance: all gates green; docs honest; ready for operator deployment.

---

## P5 — Human/operator & legal checklist (do not fabricate; prepare docs only)

**Status (2026-12-27): intentionally left open — every build-side
preparation is done; these six items are human/legal/operator work that
the build agent cannot perform and must not fake.** The prepared material
for each is in place (see `docs/launch-checklist.md`, which consolidates
all of it with a pre-launch sign-off gate):

- [ ] **[HUMAN]** Legal entity vzw/ASBL statutes, governance/member rights,
      banking, member-vote conversion clause (spec §6.1/§8.2).
      — prepared: the structure is stated on the public `/funding` page
      (no payment gating); statutes themselves are Phase 0 admin
      (`docs/launch-checklist.md` §1).
- [ ] **[HUMAN]** Legal review/DPO opinion (Art. 37), DPIA sign-off,
      consumer-law review before any dues (spec §6.1/§8.1); review our
      `docs/dpia.md` + `docs/records-of-processing.md`.
      — prepared: `docs/dpia.md` (inputs, no sign-off asserted),
      `docs/records-of-processing.md` (Art. 30), `docs/launch-checklist.md`
      §2/§4 (DPO question, breach/DSR runbooks, consumer-law gate).
- [ ] **[HUMAN]** Confirm Belgian DSA Digital Services Coordinator / VRM
      posture at launch; publish single point of contact.
      — prepared: single point of contact exists as the in-app complaint
      flow (`docs/safety.md` §6, `/nl/transparency`); the DSC/VRM
      confirmation is `docs/launch-checklist.md` §3.
- [ ] **[HUMAN]** GitHub org/repo, ghcr package ownership, VPS/domain/DNS,
      deploy SSH keys and secrets; SMTP provider/domain/credentials;
      optional backup storage credentials/restic key.
      — prepared: `deploy/.env.example` + README "Deployment secrets"
      (GitHub-side), `deploy/backup/README.md` §6 (restic/bucket); no
      credentials are committed anywhere.
- [ ] **[HUMAN]** Decide/approve any future third-party services
      (Sentry/GlitchTip, Stripe donations, email provider, age/ID vendor);
      no code depends on them now.
      — verified: source scan shows zero analytics/tracking SDKs and no
      external resource loads; the processor list is exactly
      `docs/dpia.md` §7 (email/storage/hosting/push-service).
- [ ] **[HUMAN]** Dues amount and any future §8.1 proposal/vote/notice;
      donation rails/legal if/when enabled; keep no feature gating.
      — prepared: the §8.1 process + guarantees are published on
      `/funding`; no payment integration exists; no feature is gated.

---

## P6 — Creative & character pass (accepted brief, 2026-12-27)

**Status: complete** — P6-1…P6-9 all done on `feat/character-pass`
(commits `c3f6aa4` … final P6-9 commit). Everything below is checked;
the only documented deviation is the P6-6 QR decision (skipped — see
that item). Full gates green at the final commit: contracts 112, API
226 unit + 123 integration + 3 e2e, web 196, i18n 617×3, browser e2e
35/35 (chromium backend; geckodriver remains the CI default), tour +
manifest regenerated from the real build.
Full self-contained brief: [`HANDOFF.md`](./HANDOFF.md). Design language
remains [`docs/design.md`](./docs/design.md); all binding spec constraints
(HANDOFF §3 / spec §2) still apply. Existing redesign Phases 1–5 are on
`feat/design`; `docs/design.md` §7 Phase 6 (polish/proof) was folded into
P6-9 and completed with it — the screenshot tour was regenerated from the
real build (chromium backend, 25 shots + manifest).

**Follow-ons:** six concrete next ideas (bundle budget gate, invitation
share sheet, forced-colors pass, scripted keyboard tour, dependency-free
QR encoder ⚑, resting mode ⚑) are written up in [`IDEAS.MD`](./IDEAS.MD);
⚑ items need a human decision before any work starts.

**Human decisions (2026-12-27):**

- **In scope:** literal field-notebook identity (brand mark, illustration
  family, paper material details, publication layouts); key-screen moments
  (auth correspondence, letter-style conversations, bower cabinet, private
  bower glyph, closing-the-notebook end-of-day state); care/trust touches
  (quiet hours/delivery window, reading comfort, illustrated "How
  introductions work" page, invitation card, illustrated error/empty/404
  states, public promises visual summary).
- **Deferred — do not build now:** resting mode (quietly pause
  introductions); "Print my bower"/printable GDPR export; printable
  manifesto.
- **Skipped — do not implement:** seasonal or dated field notes on Today.

Shared rules for every task below: hand-authored inline SVG only
(`aria-hidden`, `focusable="false"`, `currentColor`, no text baked in, compact
bundle); no inline styles/external requests/runtime caching; Dark Reader
friendly; reduced-motion respected; nl/fr/en copy parity; existing
accessible names preserved; no metrics/urgency/dark patterns; commit per
task.

- [x] **P6-1 — Brand mark + expanded illustration family**
  - Draw a real bowerbird mark (bird arranging twigs/collected objects) in the
    hairline ink language; wire it into header/footer colophon, auth/empty
    states and app icons/favicon (update `apps/web/scripts/generate-icons.mjs`
    if needed; keep PWA manifest colour assertions intact).
  - Expand `components/ui/motifs.tsx` (or split into a small motif module)
    with the approved family: perched bird, pressed leaf, twig divider, key,
    sealed letter, folded note, closed-notebook vignette. Reuse deliberately —
    not noise on every card. Keep the set small and decorative.
  - Acceptance: new motifs render `aria-hidden`, `currentColor`, no external
    assets; unit coverage for decorative attrs if practical; build/PWA tests
    green; docs/design.md notes the mark/icons decision.

- [x] **P6-2 — Paper material system + publication layouts**
  - Add material details in built CSS only: double hairline rules, margin
    rules, subtle paper grain/gradients, tinted/deckled panel treatments,
    italic serif captions, eyebrows with rule + motif. Check Dark Reader and
    contrast; respect `prefers-reduced-motion`.
  - Turn public trust pages into publication-style layouts: pull quotes, drop
    caps, footnote-style asides, oversized serif numerals, broadsheet
    transparency tables. Keep all existing copy keys, section ids, heading
    order and table scopes.
  - Acceptance: no inline styles; CSP proof test passes; axe zero
    serious/critical; longest nl/fr strings still fit.

- [x] **P6-3 — Public trust experiences**
  - Add an illustrated public **"How introductions work"** page (e.g.
    `/:lang/how-it-works`, routes/shell links/footer, all three locales) that
    plainly explains declared-only matching, one yes/day and silent
    non-matches; no scores/percentages. Do not change existing route paths.
  - Add the **public promises visual summary** (no swipes / scores / urgency /
    ads) as quiet illustrated cards on an appropriate public surface.
  - Acceptance: new page covered by `i18n:check`, axe and e2e/public-page
    tests; links discoverable; docs updated.

- [x] **P6-4 — Key moments A: auth, bower, glyph, error/empty states**
  - **Auth as correspondence:** paper-fold, postmark/stamp motif, wax-seal
    check on confirmation in the auth shell/letter card. No fake expiry or
    urgency copy.
  - **Bower as cabinet of curiosities:** specimen-page framing — archival
    photo mats/photo-corners, dealbreakers as labelled field tags, values as
    pressed specimens. Preserve all `#bower-*` ids, accessible names and the
    zero-completion-metric rule.
  - **Private bower glyph:** deterministic decorative illustration from a
    member's declared values/languages — only declared items (no empty
    slots), personal only (never public/shareable/compared), `aria-hidden`,
    no inferring/behaviour. Add tests for determinism.
  - **Illustrated 404 / error / empty states:** field-sketch vignettes and
    warm localized copy; states stay kind and intentional.
  - Acceptance: existing bower/interaction tests keep meaning; axe green.

- [x] **P6-5 — Key moments B: letter conversations + closing the notebook**
  - Restyle the thread as correspondence: localized date headings, italic
    serif openings, quiet rules between days, note-like composer. Keep the
    10 s polling and protocol untouched — no read receipts, presence, typing
    indicators or message previews.
  - Add a deliberate **closing-the-notebook** end-of-day state on Today: quiet
    botanical divider + calm "that's everyone for today" copy, with no
    "come back tomorrow"/streak/nagging. Preserve one-yes/day and bilateral
    opt-in behaviour.
  - Acceptance: conversation/e2e tests still pass; no new protocol fields;
    nl/fr/en overflow checked.

- [x] **P6-6 — Invite as a physical invitation**
  - Render a local invitation card with the single-use code shown once;
    add localized copy-as-text. Optional locally generated QR only if it
    can be dependency-free or with human approval — **never** an external QR
    service; never log or track the code.
  - Acceptance: code still shown once/expirable/unlogged; accessible
    copy/card controls; unit/e2e coverage; no new external requests.
  - **Decision (2026-12-28, unattended session):** the optional QR is
    **skipped** — a dependency-free QR encoder is a substantial new
    dependency surface, and the "human approval" path was unavailable.
    The card ships with the Key motif, a perforated tear-off strip and two
    hand-over controls: copy the code alone, or the localized
    copy-as-text invitation (`account.inviteText` ×3). Revisit the QR only
    with explicit approval and a vetted, dependency-free encoder.

- [x] **P6-7 — Reading comfort (client-only preference)**
  - Add an on-device preference for larger text and calmer motion, stored
    locally (`localStorage`), honouring OS settings, with an accessible
    control (account/settings area). No server storage, no analytics.
    Apply via class/data attribute on `<html>` — no inline styles.
  - Acceptance: preference persists locally only; keyboard/axe green;
    CSP unaffected; docs note the client-only decision.

- [x] **P6-8 — Quiet hours / notification delivery window**
  - Add a member preference for courtesy notification delivery windows: only
    opt-in new-match/new-message email + push; **never delay magic links or
    security mail**. Default **off**; `Europe/Brussels` for the national beta
    (confirm with human if changing); validate.
  - Implement through Drizzle migration + `packages/contracts` + API delivery
    scheduling/check + account/notification UI + nl/fr/en copy. Include in
    GDPR export, retention/DPIA/architecture docs as needed; no engagement
    optimisation.
  - Acceptance: unit + integration tests for window logic and bypass of
    auth/security mail; UI tests; migration committed; docs synced.

- [x] **P6-9 — Final polish & proof (design.md Phase 6 + this pass)**
  - Complete empty-state, nl/fr/en overflow, reduced-motion and manual Dark
    Reader checks; update `docs/accessibility.md` if scope changed.
  - Run full gates: lint, typecheck, test, i18n:check, build, API e2e +
    integration, browser e2e + axe (keep production CSP proof).
  - Regenerate the 25-shot screenshot tour + `manifest.json`; update
    `docs/screenshots/README.md`/README screenshots and fix the stale README
    "currently at M5 — Trust" status line.
  - Update `docs/design.md` (implemented refinements), `docs/architecture.md`
    and any privacy/export docs; verify CSP/PWA invariants; commit cleanly.

---

## Definition of done for the whole run

**Final state (2026-12-27): every P0–P4 item is completed and committed
(P4-5 `a875a81`, P4-6 `a18ac25`); P5 remains intentionally open as
[HUMAN] work with all build-side preparation done (notes above). Full
CI-equivalent gates green at the final commit: lint, typecheck, test
(contracts 111 / API 218 unit + 122 integration + 3 e2e / web 143),
i18n 541×3, build, browser e2e 35/35 (incl. the production CSP and axe on
15 pages).**

- Every P0–P4 checkbox completed (or honestly left open with a documented
  reason if blocked by human/legal/external credentials; never fake).
- Migrations committed; contracts/web/API consistent; no raw i18n keys or
  hardcoded user-facing strings; nl/fr/en parity green.
- Unit + integration + committed browser/axe tests green in CI; lint,
  typecheck, build green.
- Spec hard constraints respected with tests where practical (no metrics,
  no urgency/dark patterns, declared-only matching, EXIF stripping, privacy,
  export/delete).
- Documentation (`README.md`, `docs/architecture.md` §0 and roadmap,
  `docs/retention.md`, `docs/dpia.md`, `docs/records-of-processing.md`,
  `docs/launch-checklist.md`, `docs/accessibility.md`,
  `deploy/backup/README.md`) accurately describes the implementation.
