# Bowerbird — Architecture & Build Plan

**Version:** 0.1 (draft for discussion)
**Date:** 2026-12-26
**Status:** Build planning. Product requirements live in [`../bowerbird-spec.md`](../bowerbird-spec.md).

---

## 1. Decisions at a glance

| Area | Decision |
|---|---|
| Language | TypeScript everywhere, strict mode |
| Frontend | **React Router v7 (framework mode)** + Vite, SPA mode, mobile-first |
| Backend | **NestJS** (REST + OpenAPI), modular by domain |
| Database | **PostgreSQL 17** + Drizzle ORM + drizzle-kit migrations |
| Jobs | pg-boss (Postgres-backed) + `@nestjs/schedule` |
| Auth | Session cookies; email magic link + passkeys (SimpleWebAuthn); no passwords, no OAuth initially |
| Realtime | Polling/SSE first; NestJS WebSocket gateway only if needed |
| i18n | nl / fr / en from day one, `/nl` `/fr` `/en` route prefixes |
| Delivery | Installable **PWA** (vite-plugin-pwa / Workbox); Capacitor wrap later if app stores are wanted |
| Hosting | Self-hosted EU VPS (Hetzner or Scaleway), Docker Compose + Caddy |
| Registry | GitHub Actions → `ghcr.io` → VPS pulls immutable image tags |
| Storage | Hetzner Object Storage (EU), S3-compatible; EXIF/GPS stripped on upload |
| Email | Brevo or Mailjet (French, EU DPA) via SMTP |
| Push | Web Push (VAPID) from NestJS; opt-in only, no engagement notifications |
| Donations | Stripe Checkout + webhook (no gating of features) |
| Observability | Sentry EU region (or self-hosted GlitchTip), Uptime Kuma, pino structured logs with redaction |
| Analytics | None by default; optionally self-hosted Umami. No engagement dashboards |
| Tests | Jest (API), Vitest (web), Playwright (E2E) |

---

## 2. Repository layout

pnpm workspaces monorepo — no Turborepo needed at this scale.

```
bowerbird/
├── apps/
│   ├── web/                  # React Router v7 framework mode, Vite, PWA
│   └── api/                  # NestJS
├── packages/
│   ├── contracts/            # Zod schemas, shared types, generated OpenAPI client types
│   └── config/               # shared tsconfig, eslint, prettier presets
├── deploy/
│   ├── compose.yml           # production stack
│   ├── compose.dev.yml       # local Postgres + Mailpit
│   ├── Caddyfile
│   └── backup/               # pg_dump + restic scripts
├── docs/
│   └── architecture.md
├── .github/workflows/        # ci.yml, release.yml, deploy.yml
├── bowerbird-spec.md
├── package.json
└── pnpm-workspace.yaml
```

---

## 3. Frontend (`apps/web`)

- **React Router v7 framework mode**, Vite, TypeScript strict.
- **SPA mode** (`ssr: false`) for the authenticated app: no Node server needed in production, Caddy serves the built assets. Framework features (routes config, loaders/actions, code splitting) remain; public pages (landing, guidelines, Funding & Promises) can be prerendered. SSR can be enabled later if ever needed.
- **PWA:** `vite-plugin-pwa` + Workbox; installable, mobile-first layout; Web Push via VAPID (note: iOS requires installation to receive push).
- **i18n:** `/nl` `/fr` `/en` URL prefixes, language negotiation, translated emails server-side too. Message catalogues live in-repo; CI checks key parity across the three languages.
- **Styling:** Tailwind CSS with accessible headless components; target WCAG 2.2 AA. UI kit/shape decided at scaffold time.
- **API client:** OpenAPI schema generated from NestJS → typed client (`openapi-typescript` + `openapi-fetch` or orval). No hand-written fetch types.
- **State/data:** server state via TanStack Query; forms with React Router actions + Zod validation from `packages/contracts`.

---

## 4. Backend (`apps/api`)

NestJS, modular by domain. Modules map to spec areas:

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
- REST + `@nestjs/swagger` → OpenAPI 3 document; DTOs validated with Zod via a shared pipe.
- **Auth:** httpOnly `Secure` `SameSite=Lax` session cookie (same-origin through Caddy). Email magic link + WebAuthn passkeys via SimpleWebAuthn. No passwords to leak, no OAuth data grab. CSRF protection + `@nestjs/throttler` rate limits.
- **Matching engine** is a pure, deterministic domain layer (seeded RNG) — unit-testable fairness properties (every eligible member shown within the expected window; no positive feedback loop). Daily-set generation runs as a **pg-boss** scheduled job; `@nestjs/schedule` for housekeeping (archiving, retention).
- **Realtime:** start with polling or SSE (`@Sse()`). No presence, no read receipts by design — no need for WebSockets at beta scale.
- **Uploads:** image processed with `sharp` (re-encode, **strip EXIF/GPS**), stored in Hetzner Object Storage; short-lived signed URLs for member-visible photos.
- **Jobs queue:** pg-boss for durable work (daily sets, email, export/delete, moderation expiry). No Redis needed.
- **Logging:** pino via `nestjs-pino`, redacting message content and personal data.
- **Audit log:** append-only table for moderation and admin actions (DSA transparency reporting).

---

## 5. Data & privacy posture

- **EU-only** compute and storage: VPS + object storage in Germany/Finland (Hetzner) or France (Scaleway); no US subprocessors for core data.
- **Minimisation:** no precise geolocation (self-declared city only); EXIF stripped; no ad/analytics SDKs; no behavioural profiling for matching (spec §4.2).
- **Rights by design:** export and delete flows built from the first schema — not bolted on.
- **Retention:** published schedule; automated retention jobs; archived conversations purged on schedule.
- **Verification vendors** (later): third-party, processor contract, no document retention; chosen in Phase 0.
- **Backups:** nightly `pg_dump` + restic to Hetzner Storage Box; restore tested on a schedule.

---

## 6. Infrastructure & deployment

**Single VPS, Docker Compose, Caddy** (Caddy terminates TLS, serves `web` static build, reverse-proxies `/api` to NestJS):

```
Internet ─► Caddy :80/:443
              ├─ /        → web static build (React Router SPA + PWA)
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
- **API:** Jest unit + integration tests against a containerised Postgres.
- **Web:** Vitest for components/logic; **Playwright** E2E for invite → onboarding → daily set → match → conversation flows.
- **i18n:** CI fails on missing nl/fr/en keys.
- **Accessibility:** automated axe checks in E2E for key pages.

---

## 8. Build milestones

| Milestone | Contents |
|---|---|
| **M0 — Foundations** | Monorepo scaffold; CI; Dockerfiles; compose + Caddy; ghcr push + first deploy of a hello-world. |
| **M1 — Identity** | Schema baseline; auth (magic link + passkey, sessions); invite flow (codes, vouchers, budgets, interest form); admin seed. |
| **M2 — Bower** | Profile sections; identity/pronouns/orientation; hours; photos with EXIF stripping; deeper questionnaire (values, dealbreakers, pace card); nl/fr/en i18n live. |
| **M3 — Matching** | Eligibility filters; alignment bands; fair-exposure scheduler; daily sets (3–5); one outgoing interest per day; match/silence; "why you're seeing them". |
| **M4 — Conversation** | Shared-prompt openers; graceful close; dormant archiving; notifications (opt-in). |
| **M5 — Trust** | Report/block; moderation queue + audit log; DSA records; export/delete flows; retention jobs. |
| **M6 — Launch readiness** | PWA polish (install, web push); Funding & Promises / transparency pages; safety resources; backups + restore drill; DPIA inputs. |

---

## 9. Open build decisions

1. **UI kit / styling details** — Tailwind + headless components assumed; specific component library at scaffold time.
2. **Object storage vs local volume** — Hetzner Object Storage assumed; local volume acceptable for earliest dev.
3. **Identity verification / age assurance vendor** — Phase 0 decision; integration point is the `auth` module.
4. **Email provider** — Brevo vs Mailjet; both EU, decide at M2.
5. **Donation rails** — Stripe assumed; decide whether donations open at beta launch or later.
6. **Sentry vs self-hosted GlitchTip** — Sentry EU is less ops; GlitchTip is fully self-hosted.
