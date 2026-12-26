# Bowerbird — Build Hand-off

**Date:** 2026-12-26
**From:** product-spec/planning session
**For:** the build agent starting work in this repo

This document is the entry point for implementation. Read it, then read the two source-of-truth documents below in full.

---

## 1. Read these first

1. [`bowerbird-spec.md`](./bowerbird-spec.md) — product spec **v0.5**. Source of truth for *what* we are building.
2. [`docs/architecture.md`](./docs/architecture.md) — stack, repo layout, deployment, milestones. Source of truth for *how*.
3. This file — current state, binding constraints, and the first task.

**Rule of precedence:** if a task or idea conflicts with the product spec, the spec wins. Never violate a hard principle; ask the human before changing a decided item.

---

## 2. What Bowerbird is

An anti-gamification, anti-monetisation dating platform for Belgium: invite-only national beta, 18+, nl/fr/en, co-op/non-profit funded (vzw/ASBL) and donation-funded, PWA-first. Core pitch: courtship as care, not extraction. No swipe economy, no desirability ranking, no pay-to-win. The app is designed to be *finished with*.

---

## 3. Binding product constraints (apply to code, UI, data, copy)

From spec §2 and throughout — treat as testable requirements:

- **Bilateral opt-in only.** Interest is only ever "yes". Non-matches are silent to both sides; no visible rejection.
- **No public metrics.** No like counts, match counts, desirability scores, rankings, leaderboards, completion scores, or popularity boosts.
- **No engineered urgency.** No streaks, FOMO notifications, countdown timers, scarcity, or "X liked you" bait. Notifications minimal, opt-in, user-controlled.
- **Declared-only matching** (§4.2). Only explicitly stated preferences are used. No behavioural profiling, no inferred traits, no learning from yes/no outcomes, no "likes boost".
- **Fair exposure** (§4.2). Weekly show budget, banded randomisation, explained introductions ("why you're seeing them").
- **Questionnaire is declarations, not a quiz.** Deeper structured questionnaire (top values, structured dealbreakers, pace card) but no compatibility %, no progress bars, no badges.
- **Daily set of 3–5 people; at most 1 outgoing interest per day.**
- **No dark patterns** anywhere (also a DSA Art. 25 compliance posture).
- **Designed to end.** No infinite feed, no re-engagement loops; a quiet/dormant account is not a failure state.
- **Funding detached.** No ads, no data sales, no pay-to-win, no purchasable invites, no feature gating by payment. Dues are deferred (spec §8.1); donations optional.
- **Invites** (§3.1): curated intake, **no waitlist position or queue number**, no public invite counts, single-use 30-day codes, vouching recorded for safety only.
- **Privacy:** EU-only processing and storage; no precise geolocation (self-declared city); strip EXIF/GPS from uploads; no third-party analytics/tracking by default; export and delete built in from the first schema; gender identity and sexual orientation are GDPR Art. 9 special-category data — explicit, granular, optional where possible.
- **18+ only.** Age assurance is Bowerbird's own commitment.
- **nl / fr / en from day one.** No hardcoded user-facing strings; CI checks key parity.
- **Accessibility:** WCAG 2.2 AA target.

---

## 4. Decisions already made (do not reopen without asking)

**Product**
- Launch country: Belgium; invite-only national beta; 18+.
- Languages: nl + fr + en (German deferred).
- Legal form: vzw/ASBL, converting to cv/coop only via member vote; light Phase 0 admin — not product scope.
- Invite supply: genesis 100–200 founder-invited, gender-balanced across languages, seeded in 2–3 cities; 2 invites/month, banked to cap 5; curated intake priorities under-represented cohorts; growth gated on safety/balance/moderation/density health review.
- Matching: declared-only, three layers (mutual eligibility → alignment → fair exposure); deeper structured questionnaire; daily set 3–5; one outgoing interest per day.
- Dues: process fixed (§8.1), amount deferred.
- Roadmap: Phase 1 daily introductions only. **Interest spaces are Phase 2 — out of scope for now.** Payments/dues are deferred.

**Technical (see `docs/architecture.md` for detail)**
- TypeScript everywhere, strict; pnpm workspaces monorepo.
- Frontend: **React Router v7 framework mode** + Vite, SPA mode, mobile-first, installable PWA. **Not Next.js.**
- Backend: **NestJS**, REST + OpenAPI, modular by domain.
- PostgreSQL 17 + Drizzle ORM + drizzle-kit migrations; pg-boss for jobs.
- Auth: session cookies; email magic link + WebAuthn passkeys; no passwords, no OAuth initially.
- Deployment: GitHub Actions → **ghcr.io** images → self-hosted EU VPS (Hetzner or Scaleway) with Docker Compose + Caddy.
- Local dev: `compose.dev.yml` with Postgres + Mailpit.

---

## 5. Current repo state

- `main` at commit `d75e024` — docs only: `bowerbird-spec.md`, `docs/architecture.md`, this hand-off. **No application code yet.**
- Git is initialised on `main`. A local remote named `inbox` exists (sandbox); **no GitHub remote, org, or registry credentials are configured yet** — the human will provide/configure these before deploy works. Don't invent credentials or attempt to push to a non-existent remote.
- `.idea/` is untracked JetBrains config — ignore it and add it to `.gitignore` in M0.
- No package manager files exist yet. Use pnpm (workspace).

---

## 6. First task: M0 — Foundations

**Goal:** a deployable, tested skeleton with zero product features. Do not build auth/matching/etc. yet.

Acceptance criteria:

- [ ] Root `.gitignore` (node_modules, dist/build output, `.env*`, `.idea/`, coverage, etc.) and `.env.example` files.
- [ ] pnpm workspace monorepo:
  - `apps/web` — React Router v7 framework mode, Vite, TS strict, SPA mode (`ssr: false`); one smoke route rendered in nl/fr/en (can be minimal, with route prefixes and a key-parity check script).
  - `apps/api` — NestJS; `GET /api/health` returning `{ status: "ok" }`; OpenAPI doc served (e.g. `/api/docs`); Zod-validated config.
  - `packages/contracts` — empty-but-wired shared Zod schemas package (health response schema as first contract).
  - `packages/config` — shared tsconfig/eslint/prettier presets.
- [ ] ESLint + Prettier configured and passing; `typecheck` script passes across the workspace.
- [ ] Tests wired and passing with a real sample each: Jest (API), Vitest (web).
- [ ] `deploy/compose.dev.yml` — Postgres 17 + Mailpit for local dev; env-driven config.
- [ ] Multi-stage Dockerfiles for `web` and `api`: small final images, non-root user, Node LTS, pnpm with frozen lockfile.
- [ ] `deploy/compose.yml` + `deploy/Caddyfile`: Caddy terminates TLS, serves the web build at `/`, reverse-proxies `/api` to the API; Postgres on the internal network only with no published port; healthchecks on services; web/api pinned by image tag (env var, defaulting to `latest` for local builds).
- [ ] GitHub Actions workflows in `.github/workflows/`:
  - `ci.yml` — on PR: install (frozen lockfile) → lint → typecheck → unit tests → build → i18n key-parity check.
  - `release.yml` — on `main`: build and push images to `ghcr.io/<owner>/bowerbird-web` and `ghcr.io/<owner>/bowerbird-api` with `sha-<short>` + `latest` tags (uses `GITHUB_TOKEN` with `packages: write`).
  - `deploy.yml` — on release/manual: SSH to VPS, `docker compose pull`, run migrations (one-shot job; may be a placeholder that succeeds until M1 adds schema), `docker compose up -d`. Expects the human to configure secrets/Environment; document required secrets in README.
- [ ] Verify locally: `docker compose -f deploy/compose.yml up --build` (or documented equivalent) serves the web smoke page and `/api/health` returns ok; unit tests pass; note exact commands and results in your hand-back message.
- [ ] Root `README.md` — what Bowerbird is (2–3 sentences), prerequisites, how to install/dev/test/run compose, required secrets, links to the spec/architecture/hand-off.
- [ ] If any M0 decision refined the architecture doc, update `docs/architecture.md` in the same commit/PR.

**Explicitly out of scope for M0:** auth, invites, profiles, questionnaire, matching, chat, payments, moderation, verification, notifications, interest spaces, dues.

Suggested M0 order: workspace + config packages → API skeleton → web skeleton → tests/lint/CI → dev compose → Dockerfiles + prod compose/Caddy → verify → README.

---

## 7. Roadmap after M0

Follow milestones **M1–M6** in `docs/architecture.md` §8:

- **M1 — Identity:** schema baseline; auth (magic link + passkey sessions); invite flow (codes, vouchers, budgets, interest form); admin seed.
- **M2 — Bower:** profile sections, identity/pronouns/orientation, photos with EXIF stripping, deeper questionnaire; nl/fr/en live.
- **M3 — Matching:** eligibility, alignment bands, fair-exposure scheduler, daily sets, one interest/day, match/silence, explained introductions.
- **M4 — Conversation:** shared-prompt openers, graceful close, dormant archiving, opt-in notifications.
- **M5 — Trust:** report/block, moderation queue + audit log, DSA records, export/delete flows, retention jobs.
- **M6 — Launch readiness:** PWA polish, web push, transparency/funding pages, safety resources, backups + restore drill, DPIA inputs.

One milestone at a time; confirm the plan for each before writing large amounts of code.

---

## 8. Working agreements for the build agent

- **Keep docs in sync.** Update the spec only for decisions the human actually approves; record new technical decisions in `docs/architecture.md` (or a short `docs/decisions.md` if notable).
- **Ask before:** adding analytics/tracking of any kind, a third-party service that processes personal data, changing a decided stack choice, or implementing anything that resembles a spec anti-pattern.
- **No personal data leaves the EU.** No analytics SDKs by default. No secrets in git; use `.env.example`.
- **Tests are required for domain logic** — especially matching/fair-exposure fairness properties (deterministic seeded scheduling: every eligible member shown within the expected window; no positive feedback loop) and i18n key parity.
- **Accessibility and i18n are acceptance criteria, not polish.**
- **Privacy in schema from day one:** data minimisation, retention fields, export/delete/retention hooks, EXIF stripping on upload.
- **Git hygiene:** small focused commits with clear messages; use branches/PRs once a GitHub remote exists; never commit `.idea/` or build artifacts.
- **Placeholders marked clearly** (`TODO(M1)` etc.) rather than hidden guesses.

---

## 9. Open questions for the human (resolve at the relevant milestone)

1. GitHub org/repo name, who owns the ghcr package, VPS provider/domain/DNS, deploy SSH key — before first deploy (blocking only for the deploy workflow to run, not for M0 local work).
2. Component library / UI kit choice (Tailwind + headless assumed) — M0/M1.
3. Email provider: Brevo vs Mailjet — M2.
4. Error tracking: Sentry EU vs self-hosted GlitchTip — M6.
5. Donation rails at beta launch (Stripe assumed) — M6.
6. Age/identity verification vendor — Phase 0 / M1 auth hooks.
7. Object storage vs local volume for photos — M2.

---

## 10. Suggested opening message for the next agent

> Read `HANDOFF.md`, `bowerbird-spec.md`, and `docs/architecture.md` in full. Then start on **M0 — Foundations** as specified in the hand-off. Ask me about any open questions before deviating, verify the stack runs locally, and commit as you go.
