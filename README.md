# Bowerbird

Bowerbird is an anti-gamification, anti-monetisation dating platform for
Belgium: invite-only national beta, 18+, Dutch/French/English, co-op/non-profit
(vzw/ASBL) funded and donation-funded. Courtship as care, not extraction — the
platform is deliberately designed to be _finished with_.

This repository is currently at **M0 — Foundations**: a deployable, tested
monorepo skeleton with zero product features (see the roadmap below).

## Documentation

- [`bowerbird-spec.md`](./bowerbird-spec.md) — product spec; source of truth for _what_ we build.
- [`docs/architecture.md`](./docs/architecture.md) — stack, repo layout, deployment, milestones; source of truth for _how_.
- [`HANDOFF.md`](./HANDOFF.md) — build hand-off: binding constraints, decided items, working agreements.

Rule of precedence: if code or a task conflicts with the spec, the spec wins.

## Stack

TypeScript (strict) everywhere · pnpm workspaces · **React Router v8**
(framework mode, SPA) + Vite + Tailwind CSS v4 + react-i18next (nl/fr/en) ·
**NestJS 12** (ESM, REST + OpenAPI) with Zod-validated config · Jest (API) /
Vitest (web) · PostgreSQL 17 (M1) · Docker Compose + Caddy · ghcr.io images.

## Prerequisites

- **Nix (recommended):** `nix develop` gives you Node 24 + pnpm 12 — the
  toolchain is pinned by `flake.nix` / `flake.lock`. Without Nix: Node 24 and
  `corepack enable` (pnpm 12.9.0 via the `packageManager` field).
- **Docker + Compose v2** for the local services and the production stack.

## Getting started

```sh
nix develop                 # or: corepack enable (needs Node 24 + pnpm 12)
pnpm install
pnpm build                  # contracts first, then the apps

# Terminal 1 — API: http://localhost:3000, Swagger UI at /api/docs
pnpm dev:api

# Terminal 2 — web: http://localhost:5173 (smoke page at /nl /fr /en)
pnpm dev:web

# Local services (Postgres 17 + Mailpit) — the apps use them from M1 on
docker compose -f deploy/compose.dev.yml up -d
```

## Quality gates

```sh
pnpm lint                                  # ESLint (workspace-wide)
pnpm format / pnpm format:check            # Prettier
pnpm typecheck                             # tsc (workspace-wide)
pnpm test                                  # Vitest (contracts, web) + Jest (API)
pnpm --filter @bowerbird/api test:e2e      # API e2e (routing + OpenAPI)
pnpm i18n:check                            # nl/fr/en key parity — CI gate
pnpm build                                 # production builds
```

CI (`.github/workflows/ci.yml`) runs all of the above on pull requests, plus a
Docker build smoke for both images.

## Docker & production stack

```sh
cp deploy/.env.example deploy/.env    # fill in IMAGE_OWNER, POSTGRES_PASSWORD, …
docker compose -f deploy/compose.yml build
docker compose -f deploy/compose.yml up -d
```

Caddy terminates TLS on :80/:443 — `/api/*` goes to the NestJS API, everything
else to the static web build. Postgres stays on the internal network with no
published port. Images are pinned by tag (`IMAGE_OWNER` + `WEB_TAG`/`API_TAG`,
default `latest` for local builds); `.github/workflows/release.yml` builds and
pushes `ghcr.io/<owner>/bowerbird-{web,api}` with immutable `sha-<short>` tags
on every push to `main`.

## Deployment secrets (configure before the first deploy)

`.github/workflows/deploy.yml` (runs after a successful Release, or manually)
needs these **GitHub repository secrets**:

| Secret                            | Purpose                                                           |
| --------------------------------- | ----------------------------------------------------------------- |
| `DEPLOY_HOST`                     | VPS hostname or IP                                                |
| `DEPLOY_USER`                     | Restricted SSH deploy user                                        |
| `DEPLOY_SSH_KEY`                  | Private key (ed25519) authorized for that user                    |
| `DEPLOY_PATH` _(optional)_        | Deploy directory — default `/opt/bowerbird`                       |
| `DEPLOY_KNOWN_HOSTS` _(optional)_ | Pinned `known_hosts` line; falls back to `ssh-keyscan` when unset |

On the server:

- `deploy/.env` (mode `600`) created from `deploy/.env.example` — operator-managed,
  never overwritten by CI.
- For **private** ghcr packages, a registry read login on the server
  (`docker login ghcr.io` with a token) before the first `docker compose pull`.

The deploy job runs in the `production` GitHub Environment — attach protection
rules there if you want manual approval. The migration step is an explicit
placeholder that succeeds until M1 adds a schema.

## Repository layout

```
apps/web        React Router v8 SPA (Vite, Tailwind v4, react-i18next)
apps/api        NestJS REST API (OpenAPI, Zod config, Jest + e2e)
packages/contracts  Shared Zod schemas — the single API/web contract
packages/config Shared tsconfig / ESLint / Prettier presets
deploy/         compose.dev.yml, compose.yml, Caddyfile, nginx.conf
.github/        ci.yml, release.yml, deploy.yml
flake.nix       Nix dev shell (Node 24 + pnpm 12)
```

## Roadmap

**M0 Foundations (this milestone)** → M1 Identity (schema, magic-link +
passkey auth, invites) → M2 Bower (profiles, questionnaire) → M3 Matching
(declared-only, fair exposure) → M4 Conversation → M5 Trust (moderation, DSA
records, export/delete) → M6 Launch readiness. Details in
[`docs/architecture.md`](./docs/architecture.md) §8.

## Privacy & principles (short version)

No ads, no data sales, no behavioural profiling, no analytics SDKs, no
engagement mechanics; EU-only processing; nl/fr/en from day one. The full list
of hard constraints lives in the spec (§2) and the hand-off (§3) — treat them
as testable requirements, not aspirations.
