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
│   └── backup/               # pg_dump + restic scripts (M6)
├── docs/
│   └── architecture.md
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
- **PWA:** `vite-plugin-pwa` + Workbox; installable, mobile-first layout; Web Push via VAPID (note: iOS requires installation to receive push). Planned for M6.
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
- **Auth:** httpOnly `Secure` `SameSite=Lax` session cookie (same-origin through Caddy). Email magic link + WebAuthn passkeys via SimpleWebAuthn. No passwords to leak, no OAuth data grab. CSRF protection + `@nestjs/throttler` rate limits. Magic links are scanner-safe (audit P0-9): the emailed **GET** serves a localized, no-JS confirmation page and consumes nothing; the **POST** (the form) consumes the token, creates the session and redirects — email scanners/prefetchers replaying GETs can neither burn a link nor create an account. An erased member's address fails cleanly onto the same quiet error page (never a unique-constraint 500) while the log carries the pseudonymous id only — M5's erasure workflow decides revive-vs-new.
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
  follow-up, the questionnaire cap, fr/en surfaces) — 24 checks, CI job
  `browser-e2e`. Not Playwright: the development machines are NixOS, where
  Playwright's downloaded browsers cannot run (stub loader refuses generic
  ELF binaries) while nix-built Firefox + geckodriver work; CI uses the
  runner's preinstalled Firefox + a pinned geckodriver download. The suite
  brings up everything itself (migrations, genesis invite, SMTP sink, API,
  built SPA with an /api proxy) and never truncates the database — a fresh
  invite code and a timestamped member per run.
- **i18n:** CI fails on missing nl/fr/en keys.
- **Accessibility:** axe-core in the browser suite over ten key pages
  (landing ×3 locales, join, invite, check-email, magic-link-error,
  account, bower ×2 locales) — **zero serious/critical violations** is the
  gate (WCAG 2.2 AA is an acceptance criterion; the one critical finding
  found so far — an unlabeled photo upload — was fixed at P0-8).

---

## 8. Build milestones

| Milestone | Contents |
|---|---|
| **M0 — Foundations** | Monorepo scaffold; CI; Dockerfiles; compose + Caddy; ghcr push + first deploy of a hello-world. |
| **M1 — Identity** | Schema baseline; auth (magic link + passkey, sessions); invite flow (codes, vouchers, budgets, interest form); admin seed. |
| **M2 — Bower** ✅ | Section-wise profile editor; identity/pronouns/attraction (no orientation labels); photos with EXIF stripping; dealbreakers + questionnaire (18 values, pace card); nl/fr/en i18n live. (§0 M2.) |
| **M3 — Matching** | Eligibility filters; alignment bands; fair-exposure scheduler; daily sets (3–5); one outgoing interest per day; match/silence; "why you're seeing them". |
| **M4 — Conversation** | Shared-prompt openers; graceful close; dormant archiving; notifications (opt-in). |
| **M5 — Trust** | Report/block; moderation queue + audit log; DSA records; export/delete flows; retention jobs. |
| **M6 — Launch readiness** | PWA polish (install, web push); Funding & Promises / transparency pages; safety resources; backups + restore drill; DPIA inputs. |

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
