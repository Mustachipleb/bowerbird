# Bowerbird

Bowerbird is an anti-gamification, anti-monetisation dating platform for
Belgium: invite-only national beta, 18+, Dutch/French/English, co-op/non-profit
(vzw/ASBL) funded and donation-funded. Courtship as care, not extraction — the
platform is deliberately designed to be _finished with_.

This repository is currently at **M5 — Trust + the character pass**: the
complete product — blocks & reports (bilateral hiding, notice-and-action),
the moderation queue with statements of reason, DSA records (appeals/
complaints, transparency report), GDPR export + account erasure and the
published retention schedule, plus the creative & character pass (brand
mark + illustration family, paper material system, public trust pages,
auth correspondence, bower specimens, letter conversations, invitation
card, reading comfort, quiet hours). On top of the M4 conversation, M3
matching, M2 bower, M1 identity and the M0 monorepo skeleton.

## Documentation

- [`bowerbird-spec.md`](./bowerbird-spec.md) — product spec; source of truth for _what_ we build.
- [`docs/architecture.md`](./docs/architecture.md) — stack, repo layout, deployment, milestones; source of truth for _how_.
- [`docs/design.md`](./docs/design.md) — visual language, design tokens, shells and page-level design plan.
- [`docs/safety.md`](./docs/safety.md) — the trust & safety model: why blocking never reveals who blocked whom and reporting never reveals the reporter, structurally.
- [`docs/retention.md`](./docs/retention.md) — the published retention schedule and the member-driven export/erasure.
- [`docs/dpia.md`](./docs/dpia.md) — DPIA inputs (processing, special-category data, lawful bases, risks) for legal review; no compliance sign-off asserted.
- [`docs/records-of-processing.md`](./docs/records-of-processing.md) — the GDPR Art. 30 record of processing activities.
- [`docs/launch-checklist.md`](./docs/launch-checklist.md) — the operational + legal launch checklist; **[HUMAN]** sign-offs marked.
- [`docs/accessibility.md`](./docs/accessibility.md) — the honest WCAG 2.2 AA checklist: automated (axe) coverage vs the manual pass; no conformance claim.
- [`docs/screenshots/`](./docs/screenshots/) — 25 verified screenshots of the happy flows, captured by the agent itself in a scripted two-person scenario (Anouk & Bram find each other); each shot is guarded by a state assertion and a byte-validated PNG.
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
  `corepack enable` (pnpm 12.31.0 via the `packageManager` field).
- **Docker + Compose v2** for the local services and the production stack.

## Getting started

```sh
nix develop                 # or: corepack enable (needs Node 24 + pnpm 12)
pnpm install
pnpm build                  # contracts first, then the apps

# Local services — required from M1 on: Postgres 17 + Mailpit (SMTP capture).
docker compose -f deploy/compose.dev.yml up -d

# Apply migrations, then seed the first admin (magic-link sign-in only):
pnpm --filter @bowerbird/api db:migrate
pnpm --filter @bowerbird/api db:seed -- --email ops@example.org --genesis 5

# Terminal 1 — API: http://localhost:3000, Swagger UI at /api/docs
pnpm dev:api

# Terminal 2 — web: http://localhost:5173 (landing page at /nl /fr /en;
# the dev server proxies /api to the API so the session cookie is same-origin)
pnpm dev:web
```

## Testing the identity flow locally

1. **Sign in as the seeded admin**: request a magic link on
   `http://localhost:5173/nl/join` with `ops@example.org`; open the link
   from Mailpit (<http://localhost:8025>) — the account page appears.
2. **Create an invite**: the account page shows the invite budget (spec
   §3.1: 2/month banked to 5) and issues a single-use 16-char code, shown
   once with a 30-day expiry.
3. **Redeem it**: `/nl/invite` with that code + a second email address +
   the 18+ attestation → magic link in Mailpit → consuming it creates the
   account, bound to the inviter.
4. **Passkeys** (optional add-on): add one from the account page with any
   platform authenticator (Touch ID / Windows Hello / phone). Headless and
   CI never need a real authenticator: the API integration suite verifies
   the full register/login ceremonies with synthetic ES256 credentials
   (`apps/api/test/helpers/webauthn-mock.ts`).

Magic links are single-use with a 15-minute TTL; every failure mode lands
on the same generic error page (no account enumeration by design).

## Building your bower locally (M2)

Sign in, then open **your bower** from the account page (`/nl/bower`). It is
six cards, each with its own save — the bower is built up over weeks and
nothing measures how "done" it is (no completeness metric):

1. **Identity** — gender, an optional note, pronouns and attraction. Attraction
   is a plain set (_women / men / nonbinary people_; all three = everyone) —
   no orientation labels are collected. Every field is optional: this is
   GDPR Art. 9 special-category data.
2. **Looking for** — intent, relationship style, birth **year** (declaration
   data for mutual age-range matching — never date of birth), a coarse city,
   and the age range you're open to.
3. **Your story** — a bio in your own voice. No prompts, no scored counters.
4. **Photos** — up to six. Every upload is re-encoded server-side (resized to
   ≤1600px, **EXIF/GPS stripped before storage**) and the card says so, because
   it's a privacy promise members should see. Photos are owner-only in M2.
5. **Dealbreakers** — structured boundaries (children / smoking / faith /
   politics / relationship style), not a scored quiz. The smoking topic asks
   "would you quit entirely?" only for occasional smokers.
6. **Values & pace** — pick up to five of 18 curated values (a set, never
   ranked) plus the pace card (meeting pace / messaging rhythm / date style).

Photos land on a local Docker volume by default (`STORAGE_DRIVER=local`,
`STORAGE_LOCAL_DIR=/data/photos`); the S3/Hetzner driver is implemented and
switched on via env (`STORAGE_DRIVER=s3` + `STORAGE_S3_*`) when a bucket
exists. Running the API on the host (dev), point `STORAGE_LOCAL_DIR` at a
writable directory (the `/data/photos` default is root-owned and only exists
inside the container). The `profiles` row is created empty on first read; the
editor saves section-wise (an omitted field is untouched, `null` clears it).

## Daily introductions (M3)

Sign in, then open **today's introductions** from the account page
(`/nl/introductions`). Each day you get up to five people whose declarations
fit yours — every card carries the concrete _why_ ("you share …", "you're
both in …"), never a score, rank or percentage. The only action is the day's
single **"yes"** (bilateral opt-in: a match forms silently when both say yes;
there is no "pass" and no rejection is ever revealed). A yes that doesn't
reciprocate within 7 days closes neutrally — "no match this round" — with
nothing revealed to either side. An empty day says so kindly; there is no
deck, no swipe, no streak and no counter anywhere.

How the daily sets work:

- **Generation**: a pg-boss job (`matching.daily-sets`) runs at 04:00
  `Europe/Brussels` and is idempotent per member per day — what was shown
  stays shown. The first read of the day also generates on demand (a safe,
  idempotent fallback), so nobody is ever stranded waiting for the job.
  Operators can generate for any date with
  `pnpm --filter @bowerbird/api build && node apps/api/dist/scripts/generate-daily-sets.js [--day YYYY-MM-DD]`.
- **Matching is declared-only**: eligibility compares what members declared
  (attraction, intent, relationship style, dealbreakers, age range,
  languages); an undeclared preference is unconstrained. Languages fall back
  to the account locale when undeclared. See the eligibility matrix and the
  fairness properties in [`docs/architecture.md`](./docs/architecture.md)
  §0 M3.
- **Config** (all optional, documented defaults in `deploy/.env.example`):
  `DAILY_SET_SIZE` (3–5, default 5; fewer eligible → show all, never pad),
  `INTEREST_TTL_DAYS` (default 7) and `JOBS_ENABLED` (default `true`; set
  `false` to run the API without the scheduler — e.g. local dev that only
  wants on-demand generation).
- **Photos** in introductions are served through the authenticated
  `/api/photos/:id` route, which lifts the M2 owner-only rule safely: the
  bytes go only to the owner (active account) or to a member whose current
  introductions/matches include the owner — denied and missing share one 404.

## Conversations (M4)

A match opens a conversation automatically (`/nl/conversations`): it starts
with a **shared-prompt opener** built from what you both declared (shared
intent, shared values or a shared language — never a score, never an
invented fact). Then it is plain conversation: send a message, or end it
gracefully with the one-tap **neutral close** (no "who closed" field exists
anywhere — an ending is a state, not a blame).

- **No pressure mechanics**: no read receipts, no online status, no typing
  indicators, no message previews or counters — the protocol has no fields
  that could carry them, so the UI cannot show them. The thread polls while
  it is open (10 s) and nothing else runs in the background.
- **Archive, not deletion**: a conversation silent for 30 days moves to the
  archive (`/nl/conversations/archived`) — cleanup, not punishment, and no
  nag notification. Everything stays readable and restorable with one tap.
  Archived content is purged after the retention window (180 days).
- **Notifications are opt-in, default off**: on the account page you can
  enable at most two emails — "new match" and "new message". There is no
  "someone liked you", no reminder and no re-engagement email, because the
  product has none. Emails never quote a message body or a name and always
  say how to turn notifications off.
- **Config**: the retention windows are contracts constants
  (`CONVERSATION_ARCHIVE_AFTER_DAYS` = 30, `CONVERSATION_RETENTION_DAYS` =
  180); the published schedule lives in
  [`docs/retention.md`](./docs/retention.md). Email delivery uses the same
  `MAIL_MODE` as the rest of the product (`memory` for dev/test, `smtp` for
  production).

## Safety, trust & your data (M5)

- **Blocking is bilateral hiding**: the pair disappears from each other's
  world in every direction (introductions, interests, messages) and the
  blocked member is **never told** — the graceful absence IS the behavior;
  there is no "blocked you" state anywhere in the protocol. Any existing
  conversation closes neutrally with the same template a member-tapped close
  uses. See [`docs/safety.md`](./docs/safety.md).
- **Reporting is notice-and-action** (DSA Art. 16): the report is internal —
  the reported member never sees it, the reporter's identity never crosses,
  and there are no public counts. Every member-affecting moderation action
  (warning/suspension/ban) carries a **statement of reason** the affected
  member sees; appeals and complaints (DSA Art. 20) run through the in-app
  flow — the single point of contact.
- **Transparency** (DSA Art. 15): the public transparency page
  (`/nl/transparency`, `/fr/transparency`, `/en/transparency`) shows
  calendar-year aggregates only — report volume, outcomes, median response
  time, appeal outcomes and the declared gender-balance share. No per-member
  data exists in the report.
- **Your data is yours** (GDPR Art. 15/17): download everything the product
  holds about you as JSON (Account → Your data), or erase your account for
  good — sessions and passkeys revoked, photos and profile removed, email
  anonymised (the address is released), safety records kept anonymised. The
  full schedule of what is kept and for how long is published in
  [`docs/retention.md`](./docs/retention.md).
- **Light verification, no badges**: membership requires a mailbox you own
  (magic-link) plus a vouching invite; there is no ID check, no trust score
  and no badge anywhere — verification is a door, not a status symbol.

## Installable app (M6 — PWA)

Bowerbird is an installable PWA (add to home screen on mobile/desktop):
`vite-plugin-pwa`/Workbox with a committed, dependency-free icon set
(`apps/web/scripts/generate-icons.mjs` regenerates them).

- **Privacy-safe by construction**: the service worker precaches **build
  artefacts only** (app shell, hashed assets, icons). There is no runtime
  caching — every `/api/*` call (session, profile, introductions, messages,
  photos) is network-only and can never be stored by the app shell. The
  browser e2e suite proves it: the built `sw.js` holds no `/api` entry and
  the live Cache API stays empty of `/api` URLs after real traffic.
- **Offline = shell only**: with no network the app loads but shows its
  normal error states — it never presents stale data.
- **Respectful updates**: a new version never reloads anything by itself;
  one quiet banner appears and the member chooses when to move to it.
- The web manifest carries brand + icons only — no prose, because a static
  manifest cannot be localised and every user-facing string must exist in
  nl/fr/en (decision recorded in architecture §0 M6).

### Web push (M6 — opt-in, neutral payloads)

Notification preferences (M4) gained a second delivery channel: web push.
The rules are the same as email — and stricter where a lock screen is
involved:

- **Opt-in only, default off.** The push row appears in notification
  settings _only_ when the browser supports push **and** the server has
  VAPID configured. No browser support, no key → no toggle, no nagging.
- **Neutral payloads.** A push carries `{title, body, url}` — a localised
  hint ("You have a new message") with **no message content and no names**.
  Lock screens are shared surfaces; the service worker renders the payload
  verbatim and stores nothing.
- **Visible-only.** Every subscription is created with
  `userVisibleOnly: true`; silent/background pushes do not exist in this
  product.
- **iOS 16.4+**: Web Push only works in an _installed_ PWA — Safari in a
  normal tab cannot receive it. The client fails quietly (no error loop);
  email remains the channel of record.
- **Fail-safe VAPID.** Without all three env values (`VAPID_SUBJECT`,
  `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`) the API reports
  `publicKey: null` and push simply does not exist. The dev stack ships no
  keys on purpose; production keys are operator-generated once on the
  server (never committed):

  ```sh
  npx web-push generate-vapid-keys
  ```

  …then set them in `deploy/.env` (see `deploy/.env.example`).

- Subscriptions are per-device metadata only: the data export lists
  endpoints (never the keys), and account erasure deletes them. Push
  delivery never gates a feature — it is a courtesy channel, like email.

## Funding, safety & community (M6 — public pages)

Four public pages (no sign-in), linked from the landing header and footer
and from each other, in nl/fr/en:

- **`/nl/how-it-works` — How introductions work** (character pass P6-3):
  the public, plain-language, illustrated explanation of the matching
  machinery as built — declare yourself, three to five people a day, one
  yes per day, yes is only ever yes (silent non-matches) — plus the public
  promises as quiet illustrated cards. No scores, percentages or
  completeness signals anywhere on the page.
- **`/nl/funding` — Funding & Promises** (spec §8): how Bowerbird is
  structured (vzw/ASBL non-profit, member-vote conversion clause) and
  funded (founding team + donations), the §7 anti-patterns as explicit
  promises (no ads / data sales / pay-to-win / premium tier / purchasable
  invites), the commitment to publish financials monthly, and the §8.1
  dues process + guarantees committed in advance. **No payment integration
  is wired up** — the page and donation policy are live; the payment rails
  (and their consumer-law review) are a deliberate later step. The monthly
  figures are an honest "to be published" placeholder until the operator
  fills them in — **no fabricated costs or runway**.
- **`/nl/safety` — Safety & Support** (spec §4.6/§6): the structural safety
  model as built (bilateral opt-in, report/block everywhere, quiet
  bilateral blocks, private reports, human moderation), safe-meeting
  guidance, and where to get help. The only external number cited is 112
  (the real pan-European emergency line) — no invented helplines.
- **`/nl/guidelines` — Community Guidelines** (spec §6): the principles the
  machinery already enforces, plus a **honest co-creation status** — these
  are the founding team's draft, to be co-created with members (per language
  community) once the member-governed structure exists. No fabricated member
  involvement.

These pages make promises the product keeps structurally; they carry no
legal-compliance claims and no dark patterns. The existing `/nl/transparency`
page (DSA aggregates) is linked from all of them.

## Quality gates

```sh
pnpm lint                                  # ESLint (workspace-wide)
pnpm format / pnpm format:check            # Prettier
pnpm typecheck                             # tsc (workspace-wide)
pnpm test                                  # Vitest (contracts, web) + Jest (API)
pnpm --filter @bowerbird/api test:e2e      # API e2e (routing + OpenAPI)
pnpm --filter @bowerbird/api test:integration  # identity flows vs real Postgres
pnpm test:e2e                              # API e2e + the committed browser suite (below)
pnpm --filter @bowerbird/e2e screenshots   # the agent-driven screenshot tour (below)
pnpm i18n:check                            # nl/fr/en key parity — CI gate
pnpm build                                 # production builds
```

The integration suite applies migrations and **truncates** whatever
`DATABASE_URL` points at — dev/test databases only (CI runs it against a
throwaway Postgres service container).

## Browser e2e + accessibility suite

`pnpm test:e2e` builds contracts/API/web, runs the API e2e suite, then the
committed browser suite (`apps/e2e`): one journey through the real product in
real Firefox — invite redemption → magic-link sign-in → the bower's six
sections (save + reload + API verification), photo upload with the
resize/EXIF-strip proof on the served bytes, the six-photo cap, the
conditional smoking follow-up, the questionnaire cap, the fr/en surfaces,
the daily introductions page, the conversations page, the PWA checks
(manifest + service worker built, registered in Firefox, and the Cache-API
proof that no `/api` response is ever stored) — followed by axe over
fifteen key pages (landing ×3 locales, join, invite, check-email,
magic-link-error, account, bower ×2, introductions, conversations, and the
public funding/safety/guidelines pages — zero serious/critical violations).
The suite's static server also serves the **production CSP** (per-build
script hashes, `apps/web/scripts/csp.mjs`), so a policy that blocks the app
fails the run. CI runs it as the `browser-e2e` job.

The same toolchain powers the **screenshot tour**
(`pnpm --filter @bowerbird/e2e screenshots`): a scripted two-person scenario
— Anouk and Bram find each other, invite → match → first message — that
captures 25 screenshots of the happy flows into [`docs/screenshots/`](./docs/screenshots/).
The model never receives images: every shot is guarded by a state assertion
(DOM or API) and every PNG is byte-validated (signature + IHDR dimensions +
size floor), with `manifest.json` as the proof. The tour runs on a fresh
throwaway `bowerbird_tour` database and never touches the dev one — see the
[docs README](./docs/screenshots/README.md) for the mechanics (including
the geckodriver screenshot-endpoint quirk) and the two bugs it caught.

Prerequisites locally:

- a dev Postgres (`docker compose -f deploy/compose.dev.yml up -d`), which
  `DATABASE_URL` points at — the suite refuses anything else (the same
  unit-tested guard the test helpers use) and **never truncates** it: every
  run uses a fresh invite code and a timestamped member;
- Firefox + geckodriver. On NixOS: `nix run nixpkgs#geckodriver` (the suite
  finds nix-built Firefox itself); override with `E2E_FIREFOX_BIN` /
  `E2E_GECKODRIVER` or put them on `PATH`. Not Playwright: its downloaded
  browsers cannot run on NixOS (stub loader refuses generic ELFs) — see
  architecture §7.

CI (`.github/workflows/ci.yml`) runs all of the above on pull requests —
including the integration suite against a throwaway Postgres service
container — plus a Docker build smoke for both images.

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

### Verify the production stack locally

The strongest local check runs the _same_ images and order as a real deploy —
build, migrate as a one-shot, bring it up, seed — and walks the identity flow
through the Caddy TLS edge (not the dev server):

```sh
cp deploy/.env.example deploy/.env   # set IMAGE_OWNER, POSTGRES_PASSWORD, and
                                     # DATABASE_URL / WEB_APP_URL / SMTP_HOST / SMTP_FROM
cd deploy
docker compose -f compose.yml build
docker compose -f compose.yml run --rm api node apps/api/dist/db/migrate.js
docker compose -f compose.yml up -d
docker compose -f compose.yml run --rm api node apps/api/dist/scripts/seed.js \
  --email ops@example.org --genesis 5
```

Then sign in at the stack's web origin and repeat the identity flow above —
for email, run the Mailpit from `compose.dev.yml` and point `SMTP_HOST` at it
(`host.docker.internal` from inside the stack; under rootless Docker, where
that address is unreachable, attach the Mailpit container to the stack's
network instead). A rootless Docker host can't bind ports `< 1024`, so map
Caddy's `:80/:443` to unprivileged host ports with a small override
(`8081:80`, `8443:443`) and set `WEB_APP_URL` to match. Keep the stack's
Postgres private — the API reaches it by the internal service name.

### Backups & restore drill (M6)

Two stateful volumes hold everything: `postgres-data` (the database) and
`photos-data` (member photo bytes). `deploy/backup/backup.sh` dumps both
into one timestamped directory (verified `pg_dump` + tarball + manifest +
sha256 checksums), and `restore.sh` restores them; cron and systemd
examples, restic off-site instructions, and the RPO/RTO story live in
[`deploy/backup/README.md`](./deploy/backup/README.md).

The restore is proven, not hoped for — `deploy/backup/restore-drill.sh`
runs the full loop locally against the dev stack: backup → restore into a
throwaway `bowerbird_drill` database → verify (row counts match the
source, the API's own drizzle client reads every restored table via
`verify-restore.js`, photo files are sha256-identical after the
round-trip) → drop the drill database. It fails loudly on any breakage:

```sh
pnpm --filter @bowerbird/api build   # once (builds verify-restore.js)
deploy/backup/restore-drill.sh --yes
```

Off-site storage, backup frequency, and the restic password are operator
decisions ([HUMAN] — README of the backup directory, §6). `backups/` is
gitignored; no dump or credential is ever committed.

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
  never overwritten by CI. From M1 on the API needs real values there:
  `DATABASE_URL`, `WEB_APP_URL`, `SMTP_HOST`, `SMTP_FROM` (the rest have
  documented defaults); `compose.yml` fails fast with a readable message
  when a required one is missing.
- For **private** ghcr packages, a registry read login on the server
  (`docker login ghcr.io` with a token) before the first `docker compose pull`.

The deploy job runs in the `production` GitHub Environment — attach protection
rules there if you want manual approval. Deploy order: pull images → run
migrations as a one-shot job (`docker compose run --rm api node
apps/api/dist/db/migrate.js`, before any new code starts) → `up -d`. A
failed migration fails the deploy and the previous version keeps running.

## Repository layout

```
apps/web        React Router v8 SPA (Vite, Tailwind v4, react-i18next)
apps/api        NestJS REST API (OpenAPI, Zod config, Jest + e2e)
apps/e2e        committed browser suite (Firefox/geckodriver + axe) — `pnpm test:e2e`
packages/contracts  Shared Zod schemas — the single API/web contract
packages/config Shared tsconfig / ESLint / Prettier presets
deploy/         compose.dev.yml, compose.yml, Caddyfile, nginx.conf
.github/        ci.yml, release.yml, deploy.yml
flake.nix       Nix dev shell (Node 24 + pnpm 12)
```

## Roadmap

**M0 Foundations + M1 Identity + M2 Bower + M3 Matching + M4 Conversation +
M5 Trust + M6 Launch readiness (build complete)** — every build TODO
(P0–P4) is done; what remains before launch is the operator/legal checklist
in [`docs/launch-checklist.md`](./docs/launch-checklist.md) (statutes, DPO/
DPIA sign-off, DSA coordinator confirmation, credentials, consumer-law
review) — all **[HUMAN]** items. Details in
[`docs/architecture.md`](./docs/architecture.md) §8; build decisions in §0.

## Privacy & principles (short version)

No ads, no data sales, no behavioural profiling, no analytics SDKs, no
engagement mechanics; EU-only processing; nl/fr/en from day one. The full list
of hard constraints lives in the spec (§2) and the hand-off (§3) — treat them
as testable requirements, not aspirations.
